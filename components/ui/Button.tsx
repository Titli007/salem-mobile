import { Pressable, PressableProps, ActivityIndicator } from "react-native";
import { forwardRef } from "react";
import { ResponsiveText } from "@/components/shared";

type ButtonVariant = "primary" | "secondary" | "tertiary" | "icon";
type ButtonColor = "sky" | "peach" | "light";

interface ButtonProps extends PressableProps {
  variant?: ButtonVariant;
  color?: ButtonColor;
  children: React.ReactNode;
  loading?: boolean;
}

const variantStyles = {
  primary: {
    sky: "bg-sky",
    peach: "bg-peach",
    light: "bg-light",
  },
  secondary: {
    sky: "bg-night border border-sky",
    peach: "bg-night border border-peach",
    light: "bg-night border border-light",
  },
  tertiary: {
    sky: "bg-transparent",
    peach: "bg-transparent",
    light: "bg-transparent",
  },
  icon: {
    sky: "bg-transparent",
    peach: "bg-transparent",
    light: "bg-transparent",
  },
};

const textStyles = {
  primary: {
    sky: "text-dark",
    peach: "text-dark",
    light: "text-dark",
  },
  secondary: {
    sky: "text-sky",
    peach: "text-peach",
    light: "text-light",
  },
  tertiary: {
    sky: "text-sky",
    peach: "text-peach",
    light: "text-light",
  },
  icon: {
    sky: "text-sky",
    peach: "text-peach",
    light: "text-light",
  },
};

const indicatorColors = {
  primary: {
    sky: "#18201B", // dark
    peach: "#18201B", // dark
    light: "#18201B", // dark
  },
  secondary: {
    sky: "#95DCFF", // sky
    peach: "#FFC479", // peach
    light: "#F4F6FF", // light
  },
  tertiary: {
    sky: "#95DCFF",
    peach: "#FFC479",
    light: "#F4F6FF",
  },
  icon: {
    sky: "#95DCFF",
    peach: "#FFC479",
    light: "#F4F6FF",
  },
};

export const Button = forwardRef<React.ElementRef<typeof Pressable>, ButtonProps>(
  ({ variant = "primary", color = "sky", children, loading, className, disabled, ...props }, ref) => {
    const baseStyle = "py-4 px-6 rounded-4xl items-center justify-center flex-row";
    const variantStyle = variantStyles[variant][color];
    const textStyle = textStyles[variant][color];
    const indicatorColor = indicatorColors[variant][color];

    return (
      <Pressable
        ref={ref}
        disabled={disabled || loading}
        className={`${baseStyle} ${variantStyle} ${className || ""} ${(disabled || loading) ? "opacity-70" : ""}`}
        {...props}
      >
        {loading && (
          <ActivityIndicator
            size="small"
            color={indicatorColor}
            style={{ marginRight: 10 }}
          />
        )}
        {typeof children === "string" ? (
          <ResponsiveText
            size="xlarge"
            className={`font-bricolage-bold ${textStyle}`}
          >
            {children}
          </ResponsiveText>
        ) : (
          children
        )}
      </Pressable>
    );
  }
);

Button.displayName = "Button";
