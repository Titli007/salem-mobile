import { ActionFooter } from "@/components/shared/ActionFooter";

interface PaywallFooterProps {
  primaryLabel: string;
  onPrimaryPress: () => void;
  primaryDisabled?: boolean;
  primaryLoading?: boolean;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  captionText?: string;
  bottomSpacing?: number;
}

export function PaywallFooter({
  primaryLabel,
  onPrimaryPress,
  primaryDisabled,
  primaryLoading,
  secondaryLabel,
  onSecondaryPress,
  captionText,
  bottomSpacing = 24,
}: PaywallFooterProps) {
  return (
    <ActionFooter
      primaryLabel={primaryLabel}
      onPrimaryPress={onPrimaryPress}
      primaryDisabled={primaryDisabled}
      primaryLoading={primaryLoading}
      secondaryLabel={secondaryLabel}
      onSecondaryPress={onSecondaryPress}
      secondaryPlacement="below"
      secondaryFontSize={14}
      secondaryLineHeight={18}
      captionText={captionText}
      captionMarginTop={16}
      captionFontSize={14}
      captionLineHeight={18}
      bottomSpacing={bottomSpacing}
    />
  );
}
