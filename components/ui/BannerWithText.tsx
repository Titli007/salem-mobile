import React from "react";
import { View, StyleSheet, Image } from "react-native";

interface BannerWithTextProps {
    svgSource: "main-home" | "onboard1" | "paywall3" | "welcome";
    style?: any;
    // Keeping these as optional for backward compatibility during transition if needed
    text?: string;
    textColor?: string;
    fontSize?: number;
    fontWeight?: string;
    fontFamily?: string;
}

// Dimensions for each image (to maintain aspect ratio)
const BANNER_DIMENSIONS = {
    "main-home": { width: 354, height: 92 },
    onboard1: { width: 354, height: 82 },
    paywall3: { width: 354, height: 104 },
    welcome: { width: 354, height: 82 },
};

// PNG file paths (reverted from SVGs for production reliability)
const BANNER_PATHS = {
    "main-home": require("@/assets/images/reverted_home.png"),
    onboard1: require("@/assets/images/reverted_welcome.png"),
    paywall3: require("@/assets/images/paywall3_image.png"),
    welcome: require("@/assets/images/welcome_image.png"),
};

export const BannerWithText: React.FC<BannerWithTextProps> = ({
    svgSource,
    style,
    
}) => {
    const dimensions = BANNER_DIMENSIONS[svgSource] || BANNER_DIMENSIONS["main-home"];
    const imageSource = BANNER_PATHS[svgSource] || BANNER_PATHS["main-home"];

    return (
        <View style={[styles.container, { aspectRatio: dimensions.width / dimensions.height }, style]}>
            <Image
                source={imageSource}
                style={styles.image}
                resizeMode="contain"
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        width: "100%",
        justifyContent: "center",
        alignItems: "center",
        overflow: 'hidden',
    },
    image: {
        width: '100%',
        height: '100%',
    },
});
