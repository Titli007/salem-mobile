import * as FileSystem from "expo-file-system";
import { supabase } from "@/lib/supabase";

/**
 * Storage Service
 * 
 * Handles file uploads to Supabase Storage.
 */
export const storageService = {
    /**
     * Upload an image to Supabase Storage
     * @param uri Local file URI
     * @param bucket Bucket name (default: 'journal_images')
     * @returns Public URL of the uploaded image
     */
    async uploadImage(uri: string, bucket: string = "journal_images"): Promise<string> {
        try {
            // 1. Read file using new File API
            const file = new FileSystem.File(uri);
            const arrayBuffer = await file.arrayBuffer();

            // 2. Get current user for path
            const { data: { user } } = await supabase.auth.getUser();
            const userId = user?.id || "anonymous";

            // 3. Generate unique path
            const fileExt = uri.split(".").pop() || "jpg";
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 10)}.${fileExt}`;
            const filePath = `${userId}/${fileName}`;

            // 4. Upload to Supabase
            const { data, error } = await supabase.storage
                .from(bucket)
                .upload(filePath, arrayBuffer, {
                    contentType: `image/${fileExt === 'jpg' ? 'jpeg' : fileExt}`,
                    upsert: false,
                });

            if (error) {
                throw error;
            }

            // 4. Get Public URL
            const { data: { publicUrl } } = supabase.storage
                .from(bucket)
                .getPublicUrl(filePath);

            return publicUrl;
        } catch (error) {
            console.error("[StorageService] Upload failed:", error);
            throw error;
        }
    },

    /**
     * Upload a voice note to Supabase Storage
     * @param uri Local file URI
     * @param bucket Bucket name (default: 'journal_audio')
     */
    async uploadAudio(uri: string, bucket: string = "journal_audio"): Promise<string> {
        try {
            const file = new FileSystem.File(uri);
            const arrayBuffer = await file.arrayBuffer();

            // Get current user for path
            const { data: { user } } = await supabase.auth.getUser();
            const userId = user?.id || "anonymous";

            const fileExt = uri.split(".").pop() || "m4a";
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 10)}.${fileExt}`;
            const filePath = `${userId}/${fileName}`;

            const { error } = await supabase.storage
                .from(bucket)
                .upload(filePath, arrayBuffer, {
                    contentType: 'audio/m4a', // Standard for iOS voice memos
                    upsert: false,
                });

            if (error) throw error;

            const { data: { publicUrl } } = supabase.storage
                .from(bucket)
                .getPublicUrl(filePath);

            return publicUrl;
        } catch (error) {
            console.error("[StorageService] Audio upload failed:", error);
            throw error;
        }
    }
};
