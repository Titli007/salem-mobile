import { ActionFooter } from "@/components/shared/ActionFooter";
import { useResponsiveLayout } from "@/hooks/useResponsiveLayout";

type SecondaryPlacement = "above" | "below";

interface OnboardingFooterProps {
  primaryLabel: string;
  onPrimaryPress: () => void;
  primaryDisabled?: boolean;
  primaryLoading?: boolean;
  primaryClassName?: string;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  secondaryPlacement?: SecondaryPlacement;
  bottomSpacing?: number;
}

export function OnboardingFooter({
  primaryLabel,
  onPrimaryPress,
  primaryDisabled,
  primaryLoading,
  primaryClassName,
  secondaryLabel,
  onSecondaryPress,
  secondaryPlacement = "above",
  bottomSpacing = 20,
}: OnboardingFooterProps) {
  const { scale } = useResponsiveLayout();
  // Onboarding's secondary link ("Skip — set up later", "Maybe later",
  // "I already have an account") is a deliberate CTA, not fine print.
  // Keep it at ~18 on regular (original was 18 hard-coded) and scale
  // 16 → 18 → 20 across compact / regular / wide.
  const secondaryFontSize = scale({ compact: 16, regular: 18, wide: 20 });
  const secondaryLineHeight = scale({ compact: 20, regular: 22, wide: 24 });
  return (
    <ActionFooter
      primaryLabel={primaryLabel}
      onPrimaryPress={onPrimaryPress}
      primaryDisabled={primaryDisabled}
      primaryLoading={primaryLoading}
      primaryClassName={primaryClassName}
      secondaryLabel={secondaryLabel}
      onSecondaryPress={onSecondaryPress}
      secondaryPlacement={secondaryPlacement}
      secondaryFontSize={secondaryFontSize}
      secondaryLineHeight={secondaryLineHeight}
      bottomSpacing={bottomSpacing}
    />
  );
}
