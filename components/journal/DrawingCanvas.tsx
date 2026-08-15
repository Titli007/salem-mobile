/**
 * DrawingCanvas Component
 *
 * A modal canvas for freehand drawing in journal entries.
 * Uses react-native-signature-canvas for drawing functionality.
 */

import { useState, useRef, useEffect } from "react";
import {
  View,
  Modal,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import SignatureCanvas from "react-native-signature-canvas";
import { Ionicons } from "@expo/vector-icons";
import { ResponsiveText } from "@/components/shared";

interface DrawingCanvasProps {
  visible: boolean;
  onClose: () => void;
  onSave: (imageUri: string) => void;
}

export function DrawingCanvas({ visible, onClose, onSave }: DrawingCanvasProps) {
  const signatureRef = useRef<any>(null);
  const [penColor, setPenColor] = useState("#F4F6FF");
  const [canvasReady, setCanvasReady] = useState(false);

  const colors = [
    "#F4F6FF", // Light (white)
    "#95DCFF", // Sky (blue)
    "#E88D67", // Peach (orange)
    "#FF6B6B", // Red
    "#4ADE80", // Green
    "#FBBF24", // Yellow
  ];

  const handleClear = () => {
    signatureRef.current?.clearSignature();
  };

  const handleSave = () => {
    signatureRef.current?.readSignature();
  };

  const handleOK = (signature: string) => {
    // signature is a base64 data URI
    onSave(signature);
    onClose();
  };

  const handleEmpty = () => {
    // Canvas is empty, just close
    onClose();
  };

  const handleCanvasReady = () => {
    setCanvasReady(true);
  };

  // Reset canvas ready state when modal opens
  useEffect(() => {
    if (visible) {
      setCanvasReady(false);
      // Auto-set canvas as ready after a short delay to prevent indefinite loading
      const timer = setTimeout(() => setCanvasReady(true), 1000);
      return () => clearTimeout(timer);
    }
  }, [visible]);

  const handleColorChange = (color: string) => {
    setPenColor(color);
    // Note: react-native-signature-canvas doesn't support dynamic pen color change
    // The color is set via webStyle, so we need to re-render
  };

  // Custom web style for the canvas
  const webStyle = `
    .m-signature-pad {
      box-shadow: none;
      border: none;
      background-color: #1C1F33;
    }
    .m-signature-pad--body {
      border: none;
    }
    .m-signature-pad--footer {
      display: none;
    }
    body, html {
      background-color: #1C1F33;
    }
  `;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerButton}>
            <Ionicons name="close" size={24} color="#F4F6FF" />
          </Pressable>
          <ResponsiveText size="subheading" style={styles.headerTitle}>Draw</ResponsiveText>
          <Pressable onPress={handleSave} style={styles.headerButton}>
            <Ionicons name="checkmark" size={24} color="#95DCFF" />
          </Pressable>
        </View>

        {/* Canvas */}
        <View style={styles.canvasContainer}>
          {!canvasReady && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#95DCFF" />
            </View>
          )}
          <SignatureCanvas
            ref={signatureRef}
            onOK={handleOK}
            onEmpty={handleEmpty}
            webStyle={webStyle}
            backgroundColor="#1C1F33"
            penColor={penColor}
            minWidth={2}
            maxWidth={4}
            dotSize={3}
          />
        </View>

        {/* Color Picker */}
        <View style={styles.colorPicker}>
          {colors.map((color) => (
            <Pressable
              key={color}
              onPress={() => handleColorChange(color)}
              style={[
                styles.colorButton,
                { backgroundColor: color },
                penColor === color && styles.colorButtonSelected,
              ]}
            />
          ))}
        </View>

        {/* Bottom Toolbar */}
        <View style={styles.toolbar}>
          <Pressable onPress={handleClear} style={styles.toolButton}>
            <Ionicons name="trash-outline" size={24} color="#F4F6FF" />
            <ResponsiveText size="caption" style={styles.toolButtonText}>Clear</ResponsiveText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0F1221",
    paddingTop: 50, // Add status bar padding manually
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontWeight: "600",
    color: "#F4F6FF",
  },
  canvasContainer: {
    flex: 1,
    marginHorizontal: 16,
    marginVertical: 4,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#1C1F33",
  },
  colorPicker: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },
  colorButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: "transparent",
  },
  colorButtonSelected: {
    borderColor: "#F4F6FF",
    transform: [{ scale: 1.2 }],
  },
  toolbar: {
    flexDirection: "row",
    justifyContent: "center",
    paddingVertical: 12,
    paddingBottom: 16,
  },
  toolButton: {
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 8,
  },
  toolButtonText: {
    color: "#F4F6FF",
    marginTop: 4,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#1C1F33',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
});
