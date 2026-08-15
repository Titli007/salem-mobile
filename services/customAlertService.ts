type AlertButton = {
  text?: string;
  onPress?: () => void;
  style?: "default" | "cancel" | "destructive";
};

type AlertOptions = {
  cancelable?: boolean;
  onDismiss?: () => void;
};

type CustomAlertState = {
  visible: boolean;
  title: string;
  message?: string;
  primaryButton?: {
    text: string;
    onPress: () => void;
    style?: "default" | "destructive";
  };
  secondaryButton?: {
    text: string;
    onPress: () => void;
  };
  onRequestClose?: () => void;
};

type Listener = (state: CustomAlertState) => void;

const initialState: CustomAlertState = {
  visible: false,
  title: "",
  message: "",
};

const listeners = new Set<Listener>();
let currentState: CustomAlertState = initialState;

const emit = () => {
  listeners.forEach((listener) => listener(currentState));
};

const runAndHide = (callback?: () => void) => () => {
  customAlertService.hide();
  callback?.();
};

const normalizeButtons = (buttons?: AlertButton[]) => {
  const safeButtons = buttons?.length
    ? buttons
    : [{ text: "OK", style: "default" as const }];

  const cancelButton = safeButtons.find((button) => button.style === "cancel");
  const primaryCandidate =
    [...safeButtons].reverse().find((button) => button.style !== "cancel") ||
    safeButtons[safeButtons.length - 1];

  const primaryButton = {
    text: primaryCandidate?.text || "OK",
    onPress: runAndHide(primaryCandidate?.onPress),
    style:
      primaryCandidate?.style === "destructive" ? "destructive" : "default",
  } as const;

  const secondaryButton = cancelButton
    ? {
        text: cancelButton.text || "Cancel",
        onPress: runAndHide(cancelButton.onPress),
      }
    : undefined;

  return { primaryButton, secondaryButton };
};

export const customAlertService = {
  subscribe(listener: Listener) {
    listeners.add(listener);
    listener(currentState);

    return () => {
      listeners.delete(listener);
    };
  },

  show(state: Omit<CustomAlertState, "visible">) {
    currentState = {
      ...state,
      visible: true,
    };
    emit();
  },

  hide() {
    if (!currentState.visible) return;
    currentState = {
      ...currentState,
      visible: false,
    };
    emit();
  },

  alert(
    title: string,
    message?: string,
    buttons?: AlertButton[],
    options?: AlertOptions,
  ) {
    const { primaryButton, secondaryButton } = normalizeButtons(buttons);

    this.show({
      title,
      message,
      primaryButton,
      secondaryButton,
      onRequestClose: () => {
        this.hide();
        options?.onDismiss?.();
      },
    });
  },
};
