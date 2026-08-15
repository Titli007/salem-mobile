import {
  View,
  TextInput,
  TextInputProps,
  Pressable,
  InputAccessoryView,
  Platform,
  Keyboard,
} from "react-native";
import { forwardRef, useState, useRef } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";
import { ResponsiveText } from "@/components/shared";

interface InputProps extends TextInputProps {
  label?: string;
  showAccessoryView?: boolean;
  showDoneButton?: boolean;
}

export const Input = forwardRef<TextInput, InputProps>(function Input(
  {
    label,
    className,
    secureTextEntry,
    showAccessoryView = true,
    showDoneButton = false,
    ...props
  },
  ref,
) {
  const { scale } = useResponsiveLayout();
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const inputAccessoryViewID = useRef(
    `commonDoneButton-${Math.random().toString(36).slice(2, 10)}`,
  ).current;

  // Determine if we should hide text (only when secureTextEntry is true AND password is not visible)
  const shouldHideText = secureTextEntry && !isPasswordVisible;

  return (
    <View className={className}>
      {label && (
        <ResponsiveText
          size="body"
          className="text-light mb-2 font-bricolage"
        >
          {label}
        </ResponsiveText>
      )}
      <View
        className={`bg-night border rounded-[20px] px-4 h-14 flex-row items-center ${isFocused ? "border-sky" : "border-light"
          }`}
      >
        <TextInput
          ref={ref}
          className="text-light font-bricolage flex-1 h-full py-0"
          style={{ fontSize: scale({ compact: 18, regular: 20, wide: 22 }) }}
          placeholderTextColor="#9195A7"
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          secureTextEntry={shouldHideText}
          inputAccessoryViewID={Platform.OS === 'ios' && showAccessoryView ? inputAccessoryViewID : undefined}
          {...props}
        />
        <View className="flex-row items-center gap-2 ml-2">
          {showDoneButton && (
            <Pressable onPress={() => Keyboard.dismiss()} className="px-1 py-1">
              <ResponsiveText
                size="body"
                className="text-sky font-bricolage-semibold"
              >
                Done
              </ResponsiveText>
            </Pressable>
          )}
          {secureTextEntry && (
            <Pressable
              onPress={() => setIsPasswordVisible(!isPasswordVisible)}
              className="p-1"
            >
              <Ionicons
                name={isPasswordVisible ? "eye-off-outline" : "eye-outline"}
                size={24}
                color="#9195A7"
              />
            </Pressable>
          )}
        </View>
      </View>

      {Platform.OS === 'ios' && showAccessoryView && (
        <InputAccessoryView nativeID={inputAccessoryViewID}>
          <View className="bg-[#2D3045] p-2 flex-row justify-end border-t border-light/20">
            <Pressable
              onPress={() => Keyboard.dismiss()}
              className="px-4 py-1"
            >
              <ResponsiveText
              size="subheading"
              className="text-sky font-bricolage-semibold"
            >Done</ResponsiveText>
            </Pressable>
          </View>
        </InputAccessoryView>
      )}
    </View>
  );
});
