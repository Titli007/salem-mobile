import {
  View,
  Pressable,
  Image,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Keyboard,
  TouchableWithoutFeedback,
  FlatList,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useEditorBridge, RichText, TenTapStartKit, useBridgeState } from "@10play/tentap-editor";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { Paths } from "expo-file-system";
import { Feather } from "@expo/vector-icons";
import { DrawingCanvas } from "@/components/journal/DrawingCanvas";
import { journalService } from "@/services";
import { ImagePreviewModal } from "@/components/journal";
import { ScreenHeader } from "@/components/shared/ScreenHeader";
import { ResponsiveText } from "@/components/shared";
import { router } from "expo-router";
import { useState, useEffect, useRef, useCallback, memo } from "react";
import { useIsFocused } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useJournal, useJournalMedia } from "@/hooks";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

const JOURNAL_SELECTION_COLOR = "rgba(149, 220, 255, 0.35)";

// Memoized voice-note card for the horizontal FlatList. Receives only the
// values it needs (uri, index, playing/progress flags + stable callbacks) so
// rows that aren't the actively-playing one don't re-render as playback
// progresses.
interface VoiceNoteCardProps {
  uri: string;
  index: number;
  isPlaying: boolean;
  playbackProgress: number;
  onPlay: (uri: string) => void;
  onDelete: (uri: string) => void;
}

const VoiceNoteCard = memo(function VoiceNoteCard({
  uri,
  index,
  isPlaying,
  playbackProgress,
  onPlay,
  onDelete,
}: VoiceNoteCardProps) {
  return (
    <View
      className="bg-night rounded-2xl items-center justify-center overflow-hidden"
      style={{ width: 72, height: 72 }}
    >
      <Pressable
        onPress={() => onPlay(uri)}
        className="w-9 h-9 bg-sky rounded-full items-center justify-center"
      >
        <Ionicons
          name={isPlaying ? "pause" : "play"}
          size={18}
          color="#1C1F33"
        />
      </Pressable>
      <ResponsiveText
        size="tabLabel"
        className="text-light/80 font-bricolage mt-1"
      >
        Voice {index + 1}
      </ResponsiveText>
      <Pressable
        onPress={() => onDelete(uri)}
        className="absolute top-0.5 right-0.5 p-1"
        hitSlop={8}
      >
        <Ionicons name="close-circle" size={16} color="#F4F6FF" />
      </Pressable>
      {/* Bottom progress bar — only visible while this note plays. */}
      {isPlaying && (
        <View className="absolute bottom-0 left-0 right-0 h-1 bg-light/10">
          <View
            className="h-full bg-sky"
            style={{ width: `${Math.round(playbackProgress * 100)}%` }}
          />
        </View>
      )}
    </View>
  );
});

// Journal - Write Entry Screen with Rich Text Editor
export default function JournalWriteScreen() {
  const isFocused = useIsFocused();
  const { scale } = useResponsiveLayout();
  const [title, setTitle] = useState("");
  const [entryId, setEntryId] = useState<string | null>(null);
  const [imageUris, setImageUris] = useState<string[]>([]);
  const [voiceNoteUris, setVoiceNoteUris] = useState<string[]>([]);
  const [playingVoiceNoteUri, setPlayingVoiceNoteUri] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [showDrawingCanvas, setShowDrawingCanvas] = useState(false);
  const [selectedImageUri, setSelectedImageUri] = useState<string | null>(null);
  // User can hide the TT/B/I/U formatting pill (via the X in the bottom
  // toolbar) to free vertical space for the editor without dismissing the
  // keyboard. Reset on blur so it reappears when the user re-focuses.
  const [formattingHidden, setFormattingHidden] = useState(false);
  // Tracks whether the OS keyboard is visible. Used (instead of
  // editorState.isFocused) to gate the formatting+Done toolbar so it stays
  // mounted during the dismiss animation — keyboardDidHide fires AFTER the
  // animation completes, which means the toolbar doesn't collapse mid-touch
  // and the user's finger can't end up over the editor → no re-focus flicker.
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  // Keyboard height (Android only): we manually pad the content up by this when
  // the keyboard opens, because SDK 54 edge-to-edge breaks adjustResize /
  // KeyboardAvoidingView, so the bottom toolbar would otherwise stay hidden
  // behind the keyboard.
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  // Tracks focus of the title input itself. Used so the title doesn't collapse
  // while you're editing the title (the keyboard is up then too). We can't use
  // editorState.isFocused for the collapse because on Android it doesn't
  // reliably reset to false on keyboard dismiss → title would stay hidden.
  const [titleFocused, setTitleFocused] = useState(false);
  
  const { createEntry, updateEntry, deleteEntry, autoSave, isSaving, lastSaved } = useJournal();
  const {
    pickImage,
    removeImage,
    getEditorImageSource,
    isRecording,
    recordingDuration,
    startRecording,
    stopRecording,
    playVoiceNote,
    stopPlaying,
    isPlaying,
    playbackProgress,
    deleteVoiceNote,
  } = useJournalMedia();

  // Track if content has been modified
  const hasModified = useRef(false);

  // Initialize the rich text editor
  const editor = useEditorBridge({
    autofocus: false,
    // When true, tentap pads the document bottom by the keyboard height and
    // scrolls the caret into view so the line being typed isn't hidden
    // behind the keyboard (RichText.tsx:100-112 for iOS, :87-97 for Android).
    avoidIosKeyboard: true,
    initialContent: "",
    bridgeExtensions: TenTapStartKit,
    webviewBaseURL: Paths.document.uri,
    theme: {
      webview: { backgroundColor: '#1C1F33' },
    },
  });

  // Use the bridge state hook to get reactive updates from the editor
  const editorState = useBridgeState(editor);
  const lastSelectionRef = useRef<{ from: number; to: number } | null>(null);

  // Inject CSS once the editor is ready
  useEffect(() => {
    if (editorState.isReady) {
      editor.injectCSS(`
        html, body {
          background-color: #1C1F33 !important;
          color: #F4F6FF !important;
          /* Always-visible white scrollbar for editors that overflow */
          scrollbar-width: thin;
          scrollbar-color: #F4F6FF transparent;
        }
        ::-webkit-scrollbar {
          width: 4px;
          -webkit-appearance: none;
        }
        ::-webkit-scrollbar-thumb {
          background-color: #F4F6FF;
          border-radius: 2px;
        }
        ::-webkit-scrollbar-track {
          background: transparent;
        }
        .ProseMirror {
          scrollbar-width: thin;
          scrollbar-color: #F4F6FF transparent;
        }
        * {
          color: #F4F6FF !important;
          caret-color: #F4F6FF !important;
        }
        body {
          font-size: 16px;
          line-height: 24px;
          padding: 16px;
          margin: 0;
        }
        ::selection,
        *::selection,
        body ::selection,
        .ProseMirror::selection,
        .ProseMirror *::selection {
          background-color: ${Platform.OS === 'ios' ? 'rgba(149, 220, 255, 0.35)' : '#95DCFF'} !important;
          color: ${Platform.OS === 'ios' ? '#F4F6FF' : '#1C1F33'} !important;
          -webkit-text-fill-color: ${Platform.OS === 'ios' ? '#F4F6FF' : '#1C1F33'} !important;
        }
        p, h1, h2, h3, h4, h5, h6, ul, ol, li, span, div {
          margin: 0 0 12px 0;
          color: #F4F6FF !important;
        }
        strong {
          font-weight: bold;
          color: #F4F6FF !important;
        }
        em {
          font-style: italic;
          color: #F4F6FF !important;
        }
        u {
          text-decoration: underline;
          color: #F4F6FF !important;
        }
        img, .ProseMirror img, body img {
          max-width: 100% !important;
          max-height: 200px !important;
          width: auto !important;
          height: auto !important;
          object-fit: contain !important;
          border-radius: 8px !important;
          margin: 8px auto !important;
          display: block !important;
        }
      `);
    }
  }, [editorState.isReady, editor]);

  useEffect(() => {
    if (!editorState.isReady) return;
    const selection = (editorState as any)?.selection as
      | { from: number; to: number }
      | undefined;
    if (!selection) return;
    if (typeof selection.from !== "number" || typeof selection.to !== "number") {
      return;
    }
    lastSelectionRef.current = selection;
  }, [(editorState as any)?.selection, editorState.isReady]);

  // Create entry on mount - REMOVED to prevent empty entries
  useEffect(() => {
    setIsInitializing(false);
  }, []);

  // Reset the manual formatting-hidden state when the editor blurs so the
  // pill comes back on next focus.
  useEffect(() => {
    if (!editorState.isFocused) setFormattingHidden(false);
  }, [editorState.isFocused]);

  // Track the OS keyboard. We use this rather than editorState.isFocused for
  // the dismiss-toolbar's visibility — see isKeyboardVisible doc above.
  useEffect(() => {
    const showSub = Keyboard.addListener("keyboardDidShow", (e) => {
      setIsKeyboardVisible(true);
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      setIsKeyboardVisible(false);
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Assistant to ensure entry exists. Wrapped in useCallback so the
  // autosave effect (which depends on it for the body-only lazy-create
  // path) doesn't restart on every render.
  const ensureEntryId = useCallback(async () => {
    if (entryId) return entryId;
    try {
      const id = await createEntry();
      setEntryId(id);
      return id;
    } catch (error) {
      console.error("Failed to create entry:", error);
      throw error;
    }
  }, [entryId, createEntry]);

  // Latest values for the autosave interval. Holding them in a ref means the
  // interval doesn't restart on every keystroke (which was the previous bug
  // — autosave fired on every input). The interval below reads from
  // saveStateRef.current each tick.
  const saveStateRef = useRef({ title, imageUris, voiceNoteUris, entryId });
  saveStateRef.current = { title, imageUris, voiceNoteUris, entryId };

  // Periodic autosave — every 5s, but only writes if hasModified is true.
  // hasModified is set by the editor state subscription and by title/media
  // change handlers. After a successful save we reset it so the next tick
  // doesn't re-write identical content.
  useEffect(() => {
    const AUTOSAVE_INTERVAL_MS = 5000;
    const interval = setInterval(async () => {
      if (!hasModified.current) return;
      const { title: currentTitle, imageUris: currentImages, voiceNoteUris: currentVoices } = saveStateRef.current;
      let currentId = saveStateRef.current.entryId;

      try {
        // Title is required — skip autosave ticks until the user has
        // typed one. hasModified stays true so we retry on next tick.
        if (!currentTitle.trim()) return;

        // Body is the load-bearing field — a user who types a paragraph
        // and backgrounds the app without setting a title used to lose
        // their entry. Title-only (no body) still doesn't autosave.
        const htmlContent = await editor.getHTML();
        const plainText = htmlContent.replace(/<[^>]*>/g, '').trim();
        if (!plainText) return;

        // Lazily create the entry if the user has been typing into a
        // body without yet tapping mic / image. Previously the early
        // `if (!currentId) return;` meant body-only entries never
        // autosaved (QA bug F-01 / JR-01).
        if (!currentId) {
          currentId = await ensureEntryId();
        }

        const effectiveTitle = currentTitle.trim();

        // Prune imageUris that the user deleted from inside the editor
        // (backspace on an embedded <img> doesn't trigger our add/remove
        // handlers). Truncate to the <img> count in the HTML so the
        // journal list count stays in sync with what the editor shows.
        const htmlImageCount = (htmlContent.match(/<img\b/gi) || []).length;
        const prunedImages = currentImages.slice(0, htmlImageCount);

        autoSave(currentId, {
          title: effectiveTitle,
          content: htmlContent,
          imageUris: prunedImages,
          voiceNoteUris: currentVoices,
        });

        if (prunedImages.length !== currentImages.length) {
          setImageUris(prunedImages);
        }

        hasModified.current = false;
      } catch (err) {
        console.error("Auto-save failed:", err);
      }
    }, AUTOSAVE_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [autoSave, editor, ensureEntryId]);

  // Track modifications from editor
  useEffect(() => {
    const unsubscribe = editor._subscribeToEditorStateUpdate(() => {
      hasModified.current = true;
    });

    return () => {
      unsubscribe();
    };
  }, [editor]);

  const handleTitleChange = useCallback((text: string) => {
    hasModified.current = true;
    setTitle(text);
  }, []);

  const insertImageIntoEditor = useCallback(
    async (uri: string) => {
      if (!uri) return;

      try {
        // Hide the TT/B/I/U formatting pill to free vertical space so the
        // inserted image is visible. Mirrors what tapping X in the bottom
        // toolbar does. We intentionally don't dismiss the keyboard from JS
        // here — every JS-side dismiss attempt flickered against tentap's
        // keyboardDisplayRequiresUserAction=false. User can tap the iOS
        // native Done in the accessory bar if they want the keyboard down.
        setFormattingHidden(true);

        const editorSource = await getEditorImageSource(uri);
        const currentHtml = await editor.getHTML();

        // Inline styles guarantee these constraints win the cascade — the
        // global `img {}` rule in injectCSS was losing to whatever TipTap's
        // image extension applies, producing oversized + left-aligned images.
        // `display:block + margin:0 auto` centers; `object-fit:contain`
        // preserves aspect ratio when both max-width and max-height clamp.
        const imgStyle = [
          "max-width: 100% !important",
          "max-height: 200px !important",
          "width: auto !important",
          "height: auto !important",
          "object-fit: contain !important",
          "border-radius: 8px",
          "margin: 8px auto",
          "display: block",
        ].join("; ");

        // Append image + a trailing empty paragraph. Without the <p></p>,
        // the image becomes the last block node and the cursor can't land
        // below it — pressing Enter then deletes the image (ProseMirror's
        // default for block nodes with no following node). The trailing
        // paragraph also gives us somewhere to focus the caret afterward.
        const nextHtml = `${currentHtml || ""}<img src="${editorSource}" style="${imgStyle}" /><p></p>`;
        editor.setContent(nextHtml);

        // Small delay lets tentap process the new content tree before we
        // try to focus into the trailing paragraph.
        setTimeout(() => editor.focus("end"), 50);
      } catch (err) {
        console.error("Failed to insert image into editor:", err);
      }
    },
    [editor, getEditorImageSource],
  );

  const handleSave = async () => {
    // Title is required.
    if (!title.trim()) {
      Alert.alert("Title required", "Please add a title before saving.");
      return;
    }
    try {
      const currentId = await ensureEntryId();
      const htmlContent = await editor.getHTML();
      // Prune imageUris that the user removed in-editor — see autosave
      // comment for rationale.
      const htmlImageCount = (htmlContent.match(/<img\b/gi) || []).length;
      const prunedImages = imageUris.slice(0, htmlImageCount);
      if (prunedImages.length !== imageUris.length) {
        setImageUris(prunedImages);
      }
      await updateEntry(currentId, {
        title,
        content: htmlContent,
        imageUris: prunedImages,
        voiceNoteUris,
      });
      router.back();
    } catch (error) {
      console.error("Failed to save entry:", error);
      Alert.alert("Error", "Failed to save entry. Please try again.");
    }
  };

  const handleClose = async () => {
    // If we created an entry but it's empty and not manually saved, we should consider deleting it
    // But since we now use lazy creation, entryId will only exist if there was some content or media

    if (entryId && !hasModified.current) {
      const htmlContent = await editor.getHTML();
      const isActuallyEmpty = !title.trim() && (!htmlContent || htmlContent === "<p></p>") && imageUris.length === 0 && voiceNoteUris.length === 0;

      if (isActuallyEmpty) {
        try {
          await deleteEntry(entryId);
        } catch (err) {
          console.error("Failed to delete empty entry on close:", err);
        }
      }
    }

    router.back();
  };

  const handleAddImage = async () => {
    try {
      const currentId = await ensureEntryId();
      const uri = await pickImage(currentId);
      if (uri) {
        hasModified.current = true;
        setImageUris((prev) => [...prev, uri]);
        await insertImageIntoEditor(uri);
      }
    } catch (err) {
      console.error("Failed to add image:", err);
    }
  };

  const handleRemoveImage = async (uri: string) => {
    await removeImage(uri);
    hasModified.current = true;
    setImageUris((prev) => prev.filter((u) => u !== uri));
  };

  const handleVoiceInput = async () => {
    try {
      const currentId = await ensureEntryId();
      if (isRecording) {
        const uri = await stopRecording(currentId);
        if (uri) {
          hasModified.current = true;
          setVoiceNoteUris((prev) => [...prev, uri]);
        }
      } else {
        await startRecording();
      }
    } catch (err) {
      console.error("Failed to handle voice input:", err);
    }
  };

  const handlePlayVoiceNote = useCallback(async (uri: string) => {
    if (isPlaying && playingVoiceNoteUri === uri) {
      await stopPlaying();
      setPlayingVoiceNoteUri(null);
    } else {
      if (isPlaying) {
        await stopPlaying();
      }
      await playVoiceNote(uri);
      setPlayingVoiceNoteUri(uri);
    }
  }, [isPlaying, playingVoiceNoteUri, stopPlaying, playVoiceNote]);

  const handleDeleteVoiceNote = useCallback(async (uri: string) => {
    Alert.alert(
      "Delete Voice Note",
      "Are you sure you want to delete this voice note?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (playingVoiceNoteUri === uri) {
              await stopPlaying();
              setPlayingVoiceNoteUri(null);
            }
            await deleteVoiceNote(uri);
            hasModified.current = true;
            setVoiceNoteUris((prev) => prev.filter((u) => u !== uri));
          },
        },
      ]
    );
  }, [playingVoiceNoteUri, stopPlaying, deleteVoiceNote]);

  // Stable renderItem for the voice-note FlatList. Each row is the memoized
  // VoiceNoteCard so non-playing rows skip re-render during playback ticks.
  const renderVoiceNote = useCallback(
    ({ item: uri, index }: { item: string; index: number }) => (
      <VoiceNoteCard
        uri={uri}
        index={index}
        isPlaying={isPlaying && playingVoiceNoteUri === uri}
        playbackProgress={playbackProgress}
        onPlay={handlePlayVoiceNote}
        onDelete={handleDeleteVoiceNote}
      />
    ),
    [isPlaying, playingVoiceNoteUri, playbackProgress, handlePlayVoiceNote, handleDeleteVoiceNote],
  );

  const handleHighlight = () => {
    setShowDrawingCanvas(true);
  };

  const handleDrawingSave = (imageUri: string) => {
    hasModified.current = true;
    setImageUris((prev) => [...prev, imageUri]);
    void insertImageIntoEditor(imageUri);
  };

  const formatDuration = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const formatLastSaved = (): string => {
    if (!lastSaved) return "";
    const now = new Date();
    const diff = Math.floor((now.getTime() - lastSaved.getTime()) / 1000);
    if (diff < 5) return "Saved";
    if (diff < 60) return `Saved ${diff}s ago`;
    return `Saved ${Math.floor(diff / 60)}m ago`;
  };

  if (isInitializing) {
    return (
      <SafeAreaView className="flex-1 bg-dark">
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#F4F6FF" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-dark">
      <KeyboardAvoidingView
        // iOS: "padding" lifts content above the keyboard. Android: undefined —
        // the manifest's windowSoftInputMode=adjustResize already resizes the
        // window, so the bottom toolbar (marginTop:auto) lands above the
        // keyboard on its own. "height" here fought adjustResize and left the
        // toolbar hidden behind the keyboard.
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
      >
        {/* Tap-outside-to-dismiss. Android-only: on iOS we expose the WebView's
            native keyboard accessory bar (via hideKeyboardAccessoryView={false}
            below), which has its own Done button handled by the OS — calling
            editor.blur() ourselves on iOS caused the keyboard to flicker
            after the first dismiss because the WebView would re-grab focus
            (keyboardDisplayRequiresUserAction=false in tentap means it can
            re-open without a user gesture). */}
        <View
          className="flex-1 px-6 pt-4"
          style={
            Platform.OS === "android" && isKeyboardVisible
              ? { paddingBottom: keyboardHeight }
              : undefined
          }
        >
        {/* Tap-to-dismiss wraps ONLY the header + title. The RichText editor
            below is deliberately NOT wrapped: on Android, taps on the WebView
            bubble up to this handler, so including the editor made every tap on
            the description blur it and dismiss the keyboard — and it wouldn't
            reopen. */}
        <TouchableWithoutFeedback
          onPress={() => {
            if (Platform.OS === "android") {
              try { editor.blur(); } catch {}
            }
            Keyboard.dismiss();
          }}
          accessible={false}
        >
        <View>
          <ScreenHeader
            onBackPress={handleClose}
            centerTitle
            titleContent={
              <View className="items-center flex-1 mx-2">
                <ResponsiveText
                  size="heading"
                  className="text-light font-bricolage-bold text-center"
                  numberOfLines={1}
                >
                  {title || "Journal Entry"}
                </ResponsiveText>
                {lastSaved && !isRecording && (
                  <ResponsiveText
                    size="caption"
                    className="text-light/50 font-bricolage mt-1"
                  >
                    {formatLastSaved()}
                  </ResponsiveText>
                )}
                {isRecording && (
                  <ResponsiveText
                    size="caption"
                    className="text-peach font-bricolage mt-1"
                  >
                    Recording…
                  </ResponsiveText>
                )}
              </View>
            }
            rightContent={
              <Pressable
                onPress={handleSave}
                disabled={isSaving || !title.trim()}
                className="w-11 h-11 items-center justify-center"
                style={{ opacity: !title.trim() ? 0.4 : 1 }}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#95DCFF" />
                ) : (
                  <Image
                    source={require("@/assets/icons/Tick_Sky.png")}
                    className="w-11 h-11"
                    resizeMode="contain"
                  />
                )}
              </Pressable>
            }
          />

          {/* Title Input — collapses (Apple Notes style) while the body editor
              is focused, freeing vertical space; the title stays visible in the
              header bar. Reappears when the keyboard/editor is dismissed.
              Gated on editorState.isFocused (not isKeyboardVisible) so editing
              the title itself doesn't hide it. */}
          {(!isKeyboardVisible || titleFocused) && (
            <Animated.View
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(140)}
            >
              <TextInput
                value={title}
                onChangeText={handleTitleChange}
                onFocus={() => setTitleFocused(true)}
                onBlur={() => setTitleFocused(false)}
                placeholder="It takes courage to be kind"
                placeholderTextColor="rgba(244, 246, 255, 0.5)"
                selectionColor={JOURNAL_SELECTION_COLOR}
                multiline
                className="text-light font-bricolage-bold mb-6"
                style={{
                  fontSize: scale({ compact: 28, regular: 32, wide: 36 }),
                  lineHeight: scale({ compact: 34, regular: 38, wide: 44 }),
                }}
              />
            </Animated.View>
          )}
        </View>
        </TouchableWithoutFeedback>

          {/* Rich Text Editor.
              hideKeyboardAccessoryView={true} suppresses iOS's native input
              accessory bar (the row with prev/next/Done). prev/next don't
              function for a single contenteditable, so the bar was cosmetic
              clutter. Custom Done lives in the formatting toolbar below,
              gated on isKeyboardVisible (post-dismiss-animation) instead of
              isFocused (instant) to avoid the layout-shift re-focus flicker. */}
          <Animated.View layout={LinearTransition.duration(220)} className="flex-1 mb-4">
            <RichText
              editor={editor}
              hideKeyboardAccessoryView={true}
              style={{ flex: 1, backgroundColor: '#1C1F33' }}
              originWhitelist={['*']}
              domStorageEnabled={true}
              mixedContentMode="always"
              allowFileAccess={true}
              allowFileAccessFromFileURLs={true}
              allowUniversalAccessFromFileURLs={true}
              allowingReadAccessToURL={
                Platform.OS === 'ios' ? Paths.document.uri : undefined
              }
              showsVerticalScrollIndicator={false}
            />
          </Animated.View>

          {/* Footer group — voice cards + recording + formatting + bottom
              toolbar all pinned to the bottom via marginTop:auto. Without
              this they were rendering right after the editor (whose flex-1
              doesn't always fill — a WebView sizing quirk when content is
              small), leaving a big visible gap between voice cards and the
              bottom toolbar. */}
          <View style={{ marginTop: "auto" }}>
          {/* Voice Notes — compact horizontal FlatList. FlatList (instead of
              ScrollView) wins the responder fight against the inner Pressables
              when the user starts a horizontal drag from over the play button
              or delete X — ScrollView would otherwise let those Pressables
              hold the touch and the row wouldn't scroll. Each card is 72px so
              4-5 fit per row; scrolls beyond that. Sky progress bar fills the
              bottom edge of the actively playing card. */}
          {voiceNoteUris.length > 0 && (
            <FlatList
              data={voiceNoteUris}
              keyExtractor={(uri) => uri}
              horizontal
              showsHorizontalScrollIndicator={false}
              className="mb-3"
              contentContainerStyle={{ gap: 6 }}
              keyboardShouldPersistTaps="handled"
              renderItem={renderVoiceNote}
            />
          )}

          {/* Recording Indicator */}
          {isRecording && (
            <View className="bg-peach/20 rounded-2xl p-4 mb-4 flex-row items-center justify-center">
              <View className="w-3 h-3 bg-peach rounded-full mr-3" />
              <ResponsiveText size="body" className="text-peach font-bricolage">
                Recording... {formatDuration(recordingDuration)}
              </ResponsiveText>
            </View>
          )}

          {/* Text Formatting Toolbar — TT/B/I/U pill above the keyboard.
              Gated on isKeyboardVisible (driven by keyboardDidShow/Hide)
              rather than editorState.isFocused so it persists through the
              keyboard's dismiss animation (avoiding the layout-shift
              re-focus flicker). Done has moved to the bottom toolbar. */}
          {isKeyboardVisible && !formattingHidden && (
            <View className="bg-light rounded-full px-2 py-1.5 flex-row mb-4 self-start shadow-lg shadow-black/20 z-10" style={{ gap: 4 }}>
              <Pressable
                onPress={() => (editor as any).toggleHeading?.(1)}
                className={`w-12 h-12 rounded-full items-center justify-center ${editorState.headingLevel === 1 ? "bg-peach" : ""}`}
              >
                <ResponsiveText size="body" className="text-dark font-semibold">TT</ResponsiveText>
              </Pressable>

              <Pressable
                onPress={() => editor.toggleBold()}
                className={`w-12 h-12 rounded-full items-center justify-center ${editorState.isBoldActive ? "bg-peach" : ""}`}
              >
                <ResponsiveText
                  size="xlarge"
                  className="text-dark"
                  style={{
                    fontFamily: "Times New Roman",
                    fontWeight: "700",
                  }}
                >
                  B
                </ResponsiveText>
              </Pressable>

              <Pressable
                onPress={() => editor.toggleItalic()}
                className={`w-12 h-12 rounded-full items-center justify-center ${editorState.isItalicActive ? "bg-peach" : ""}`}
              >
                <ResponsiveText
                  size="xlarge"
                  className="text-dark"
                  style={{
                    fontFamily: "Times New Roman",
                    fontStyle: "italic",
                  }}
                >
                  I
                </ResponsiveText>
              </Pressable>

              <Pressable
                onPress={() => editor.toggleUnderline()}
                className={`w-12 h-12 rounded-full items-center justify-center ${editorState.isUnderlineActive ? "bg-peach" : ""}`}
              >
                <ResponsiveText
                  size="xlarge"
                  className="text-dark"
                  style={{
                    fontFamily: "Times New Roman",
                    textDecorationLine: "underline",
                  }}
                >
                  U
                </ResponsiveText>
              </Pressable>
            </View>
          )}

          
          {/* Bottom Toolbar */}
          <View className="bg-night rounded-full p-2 flex-row items-center justify-center gap-2 mb-4 self-center">
            {/* Toggles the TT/B/I/U formatting pill. Icon flips between X
                (toolbar visible → tap to close) and chevron-up (toolbar
                hidden → tap to show again). Header back button handles
                navigation away from the screen. */}
            <Pressable
              onPress={() => setFormattingHidden((v) => !v)}
              className="w-11 h-11 bg-light rounded-full items-center justify-center"
            >
              <Ionicons
                name={formattingHidden ? "chevron-up" : "close"}
                size={24}
                color="#1C1F33"
              />
            </Pressable>

            <Pressable
              onPress={handleHighlight}
              className="w-11 h-11 rounded-full items-center justify-center"
            >
              <Ionicons name="brush-outline" size={24} color="#F4F6FF" />
            </Pressable>

            <Pressable
              onPress={handleAddImage}
              className="w-11 h-11 rounded-full items-center justify-center"
            >
              <Ionicons name="image-outline" size={24} color="#F4F6FF" />
            </Pressable>

            <Pressable
              onPress={handleVoiceInput}
              className={`w-11 h-11 rounded-full items-center justify-center ${isRecording ? "bg-peach" : ""
                }`}
            >
              <Ionicons
                name={isRecording ? "stop" : "mic-outline"}
                size={24}
                color={isRecording ? "#1C1F33" : "#F4F6FF"}
              />
            </Pressable>

            {/* Done — only shown while the keyboard is up. Tied to
                isKeyboardVisible (keyboardDidShow/Hide) so it persists
                through the dismiss animation and disappears AFTER the
                keyboard is fully down — avoids the layout-shift flicker. */}
            {isKeyboardVisible && (
              <Pressable
                onPress={() => {
                  try { editor.blur(); } catch {}
                  Keyboard.dismiss();
                }}
                className="w-11 h-11 bg-sky rounded-full items-center justify-center"
              >
                <Ionicons name="checkmark" size={24} color="#1C1F33" />
              </Pressable>
            )}
          </View>
          </View>
        </View>
      </KeyboardAvoidingView>


      {/* Drawing Canvas Modal */}
      <DrawingCanvas
        visible={showDrawingCanvas}
        onClose={() => setShowDrawingCanvas(false)}
        onSave={handleDrawingSave}
      />

      {/* Image Preview Modal */}
      <ImagePreviewModal
        visible={!!selectedImageUri}
        imageUri={selectedImageUri}
        onClose={() => setSelectedImageUri(null)}
      />
    </SafeAreaView>
  );
}
