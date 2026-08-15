import { Pressable, PressableProps } from "react-native";
import { ResponsiveText } from "@/components/shared";

interface ChipProps extends Omit<PressableProps, "children"> {
  label: string;
  selected?: boolean;
  onToggle?: (selected: boolean) => void;
  fullWidth?: boolean;
}

export function Chip({ label, selected = false, onToggle, className, fullWidth = false, ...props }: ChipProps) {
  const baseStyle = fullWidth
    ? "w-full py-5 justify-center items-center px-4 rounded-2xl"
    : "py-3 justify-center items-center px-5 rounded-3xl";
  const selectedStyle = selected
    ? "bg-peach"
    : "bg-night border border-peach";
  const textStyle = selected ? "text-dark font-bricolage-bold" : "text-peach font-bricolage";

  return (
    <Pressable
      className={`${baseStyle} ${selectedStyle} ${className || ""}`}
      onPress={() => onToggle?.(!selected)}
      {...props}
    >
      <ResponsiveText size={fullWidth ? "xlarge" : "subheading"} className={`text-center ${textStyle}`}>{label}</ResponsiveText>
    </Pressable>
  );
}
