export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      affiliate_events: {
        Row: {
          affiliate_id: string
          appsflyer_id: string | null
          attributed_slug: string | null
          attribution_source: string | null
          campaign_id: string | null
          campaign_name: string | null
          commission: number
          created_at: string
          currency: string
          environment: string
          event_type: string
          id: string
          is_new_revenue: boolean
          is_refund: boolean
          metadata: Json | null
          plan_id: string | null
          rc_subscriber_id: string | null
          revenue: number
          spark_id: string | null
          user_id: string | null
        }
        Insert: {
          affiliate_id: string
          appsflyer_id?: string | null
          attributed_slug?: string | null
          attribution_source?: string | null
          campaign_id?: string | null
          campaign_name?: string | null
          commission?: number
          created_at?: string
          currency?: string
          environment?: string
          event_type: string
          id?: string
          is_new_revenue?: boolean
          is_refund?: boolean
          metadata?: Json | null
          plan_id?: string | null
          rc_subscriber_id?: string | null
          revenue?: number
          spark_id?: string | null
          user_id?: string | null
        }
        Update: {
          affiliate_id?: string
          appsflyer_id?: string | null
          attributed_slug?: string | null
          attribution_source?: string | null
          campaign_id?: string | null
          campaign_name?: string | null
          commission?: number
          created_at?: string
          currency?: string
          environment?: string
          event_type?: string
          id?: string
          is_new_revenue?: boolean
          is_refund?: boolean
          metadata?: Json | null
          plan_id?: string | null
          rc_subscriber_id?: string | null
          revenue?: number
          spark_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_events_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_payment_methods: {
        Row: {
          affiliate_id: string
          created_at: string
          details: Json
          id: string
          is_default: boolean
          method_type: string
          proof_url: string | null
          updated_at: string
        }
        Insert: {
          affiliate_id: string
          created_at?: string
          details?: Json
          id?: string
          is_default?: boolean
          method_type: string
          proof_url?: string | null
          updated_at?: string
        }
        Update: {
          affiliate_id?: string
          created_at?: string
          details?: Json
          id?: string
          is_default?: boolean
          method_type?: string
          proof_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_payment_methods_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_payouts: {
        Row: {
          affiliate_id: string
          commission_amount: number
          created_at: string
          id: string
          paid_at: string | null
          payment_ref: string | null
          period_end: string
          period_start: string
          status: string
          total_revenue: number
        }
        Insert: {
          affiliate_id: string
          commission_amount?: number
          created_at?: string
          id?: string
          paid_at?: string | null
          payment_ref?: string | null
          period_end: string
          period_start: string
          status?: string
          total_revenue?: number
        }
        Update: {
          affiliate_id?: string
          commission_amount?: number
          created_at?: string
          id?: string
          paid_at?: string | null
          payment_ref?: string | null
          period_end?: string
          period_start?: string
          status?: string
          total_revenue?: number
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_payouts_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_tier_history: {
        Row: {
          affiliate_id: string
          created_at: string
          id: string
          new_tier: string
          previous_tier: string | null
          reason: string
          rolling_new_revenue: number
        }
        Insert: {
          affiliate_id: string
          created_at?: string
          id?: string
          new_tier: string
          previous_tier?: string | null
          reason: string
          rolling_new_revenue: number
        }
        Update: {
          affiliate_id?: string
          created_at?: string
          id?: string
          new_tier?: string
          previous_tier?: string | null
          reason?: string
          rolling_new_revenue?: number
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_tier_history_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "affiliate_tier_history_new_tier_fkey"
            columns: ["new_tier"]
            isOneToOne: false
            referencedRelation: "affiliate_tiers"
            referencedColumns: ["name"]
          },
        ]
      }
      affiliate_tiers: {
        Row: {
          commission_rate: number
          created_at: string
          description: string | null
          label: string
          name: string
          sort_order: number
          threshold: number
        }
        Insert: {
          commission_rate: number
          created_at?: string
          description?: string | null
          label: string
          name: string
          sort_order: number
          threshold?: number
        }
        Update: {
          commission_rate?: number
          created_at?: string
          description?: string | null
          label?: string
          name?: string
          sort_order?: number
          threshold?: number
        }
        Relationships: []
      }
      affiliates: {
        Row: {
          bank_proof_url: string | null
          commission_rate: number
          created_at: string
          current_tier: string
          email: string | null
          id: string
          magic_link_url: string | null
          name: string
          onelink_url: string | null
          payout_details: string | null
          payout_method: string | null
          rolling_new_revenue: number
          rolling_new_revenue_updated_at: string | null
          slug: string
          status: string
          tier_awarded_at: string | null
          tier_grace_expires_at: string | null
          type: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          bank_proof_url?: string | null
          commission_rate?: number
          created_at?: string
          current_tier: string
          email?: string | null
          id?: string
          magic_link_url?: string | null
          name: string
          onelink_url?: string | null
          payout_details?: string | null
          payout_method?: string | null
          rolling_new_revenue?: number
          rolling_new_revenue_updated_at?: string | null
          slug: string
          status?: string
          tier_awarded_at?: string | null
          tier_grace_expires_at?: string | null
          type?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          bank_proof_url?: string | null
          commission_rate?: number
          created_at?: string
          current_tier?: string
          email?: string | null
          id?: string
          magic_link_url?: string | null
          name?: string
          onelink_url?: string | null
          payout_details?: string | null
          payout_method?: string | null
          rolling_new_revenue?: number
          rolling_new_revenue_updated_at?: string | null
          slug?: string
          status?: string
          tier_awarded_at?: string | null
          tier_grace_expires_at?: string | null
          type?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliates_current_tier_fkey"
            columns: ["current_tier"]
            isOneToOne: false
            referencedRelation: "affiliate_tiers"
            referencedColumns: ["name"]
          },
        ]
      }
      attribution_events: {
        Row: {
          appsflyer_id: string | null
          created_at: string
          id: string
          install_time: string
          new_user_id: string
          share_event_id: string | null
          sharer_user_id: string
          spark_id: string
        }
        Insert: {
          appsflyer_id?: string | null
          created_at?: string
          id?: string
          install_time?: string
          new_user_id: string
          share_event_id?: string | null
          sharer_user_id: string
          spark_id: string
        }
        Update: {
          appsflyer_id?: string | null
          created_at?: string
          id?: string
          install_time?: string
          new_user_id?: string
          share_event_id?: string | null
          sharer_user_id?: string
          spark_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attribution_events_share_event_id_fkey"
            columns: ["share_event_id"]
            isOneToOne: false
            referencedRelation: "share_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attribution_events_spark_id_fkey"
            columns: ["spark_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_dead_letter_queue: {
        Row: {
          created_at: string
          failure_reason: string
          id: string
          original_batch_job_item_id: string
          original_error: Json | null
          retry_count: number
          sharing_id: string
          story_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          failure_reason: string
          id?: string
          original_batch_job_item_id: string
          original_error?: Json | null
          retry_count: number
          sharing_id: string
          story_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          failure_reason?: string
          id?: string
          original_batch_job_item_id?: string
          original_error?: Json | null
          retry_count?: number
          sharing_id?: string
          story_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_dead_letter_queue_sharing_id_fkey"
            columns: ["sharing_id"]
            isOneToOne: false
            referencedRelation: "sharings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_dead_letter_queue_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_dead_letter_queue_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_job_items: {
        Row: {
          batch_job_id: string
          created_at: string
          custom_id: string
          error_message: string | null
          id: string
          last_retry_at: string | null
          reflection_id: string | null
          retry_count: number
          sharing_id: string | null
          similarity: number | null
          status: string
          story_id: string | null
          user_id: string
        }
        Insert: {
          batch_job_id: string
          created_at?: string
          custom_id: string
          error_message?: string | null
          id?: string
          last_retry_at?: string | null
          reflection_id?: string | null
          retry_count?: number
          sharing_id?: string | null
          similarity?: number | null
          status?: string
          story_id?: string | null
          user_id: string
        }
        Update: {
          batch_job_id?: string
          created_at?: string
          custom_id?: string
          error_message?: string | null
          id?: string
          last_retry_at?: string | null
          reflection_id?: string | null
          retry_count?: number
          sharing_id?: string | null
          similarity?: number | null
          status?: string
          story_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_job_items_batch_job_id_fkey"
            columns: ["batch_job_id"]
            isOneToOne: false
            referencedRelation: "batch_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_job_items_reflection_id_fkey"
            columns: ["reflection_id"]
            isOneToOne: false
            referencedRelation: "reflections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_job_items_sharing_id_fkey"
            columns: ["sharing_id"]
            isOneToOne: false
            referencedRelation: "sharings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_job_items_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_job_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_jobs: {
        Row: {
          anthropic_batch_id: string
          completed_at: string | null
          completed_requests: number
          created_at: string
          error_message: string | null
          id: string
          status: string
          total_requests: number
        }
        Insert: {
          anthropic_batch_id: string
          completed_at?: string | null
          completed_requests?: number
          created_at?: string
          error_message?: string | null
          id?: string
          status?: string
          total_requests?: number
        }
        Update: {
          anthropic_batch_id?: string
          completed_at?: string | null
          completed_requests?: number
          created_at?: string
          error_message?: string | null
          id?: string
          status?: string
          total_requests?: number
        }
        Relationships: []
      }
      batch_metrics: {
        Row: {
          batches_completed: number
          batches_created: number
          created_at: string
          duration_ms: number | null
          errors: Json | null
          id: string
          notifications_sent: number
          reflections_created: number
          run_timestamp: string
          sharings_batched: number
          users_checked: number
          users_due: number
        }
        Insert: {
          batches_completed?: number
          batches_created?: number
          created_at?: string
          duration_ms?: number | null
          errors?: Json | null
          id?: string
          notifications_sent?: number
          reflections_created?: number
          run_timestamp?: string
          sharings_batched?: number
          users_checked?: number
          users_due?: number
        }
        Update: {
          batches_completed?: number
          batches_created?: number
          created_at?: string
          duration_ms?: number | null
          errors?: Json | null
          id?: string
          notifications_sent?: number
          reflections_created?: number
          run_timestamp?: string
          sharings_batched?: number
          users_checked?: number
          users_due?: number
        }
        Relationships: []
      }
      campaign_links: {
        Row: {
          affiliate_id: string
          appsflyer_shortlink_id: string | null
          campaign_name: string
          channel: string | null
          created_at: string
          id: string
          last_shared_at: string | null
          notes: string | null
          shortlink_url: string
        }
        Insert: {
          affiliate_id: string
          appsflyer_shortlink_id?: string | null
          campaign_name: string
          channel?: string | null
          created_at?: string
          id?: string
          last_shared_at?: string | null
          notes?: string | null
          shortlink_url: string
        }
        Update: {
          affiliate_id?: string
          appsflyer_shortlink_id?: string | null
          campaign_name?: string
          channel?: string | null
          created_at?: string
          id?: string
          last_shared_at?: string | null
          notes?: string | null
          shortlink_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_links_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      client_logs: {
        Row: {
          app_version: string | null
          build_version: string | null
          context: Json
          created_at: string
          device_model: string | null
          event: string
          id: string
          level: string
          message: string | null
          platform: string | null
          platform_version: string | null
          screen: string | null
          tag: string | null
          user_id: string
        }
        Insert: {
          app_version?: string | null
          build_version?: string | null
          context?: Json
          created_at?: string
          device_model?: string | null
          event: string
          id?: string
          level?: string
          message?: string | null
          platform?: string | null
          platform_version?: string | null
          screen?: string | null
          tag?: string | null
          user_id?: string
        }
        Update: {
          app_version?: string | null
          build_version?: string | null
          context?: Json
          created_at?: string
          device_model?: string | null
          event?: string
          id?: string
          level?: string
          message?: string | null
          platform?: string | null
          platform_version?: string | null
          screen?: string | null
          tag?: string | null
          user_id?: string
        }
        Relationships: []
      }
      emotion_check_ins: {
        Row: {
          created_at: string | null
          id: string
          mood: number
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          mood: number
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          mood?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "emotion_check_ins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      error_reports: {
        Row: {
          context: Json | null
          created_at: string | null
          error_message: string
          id: string
          is_resolved: boolean | null
          resolved_at: string | null
          source: string
          user_id: string | null
        }
        Insert: {
          context?: Json | null
          created_at?: string | null
          error_message: string
          id?: string
          is_resolved?: boolean | null
          resolved_at?: string | null
          source: string
          user_id?: string | null
        }
        Update: {
          context?: Json | null
          created_at?: string | null
          error_message?: string
          id?: string
          is_resolved?: boolean | null
          resolved_at?: string | null
          source?: string
          user_id?: string | null
        }
        Relationships: []
      }
      home_state_messages: {
        Row: {
          button_text: string
          created_at: string | null
          icon_name: string | null
          id: number
          message: string
          state: string
        }
        Insert: {
          button_text: string
          created_at?: string | null
          icon_name?: string | null
          id?: never
          message: string
          state: string
        }
        Update: {
          button_text?: string
          created_at?: string | null
          icon_name?: string | null
          id?: never
          message?: string
          state?: string
        }
        Relationships: []
      }
      language_detection_logs: {
        Row: {
          context: string
          created_at: string | null
          detected_language: string
          id: string
          meta: Json
          type: string
          user_id: string | null
        }
        Insert: {
          context: string
          created_at?: string | null
          detected_language: string
          id?: string
          meta: Json
          type: string
          user_id?: string | null
        }
        Update: {
          context?: string
          created_at?: string | null
          detected_language?: string
          id?: string
          meta?: Json
          type?: string
          user_id?: string | null
        }
        Relationships: []
      }
      paths: {
        Row: {
          arc_plan: Json
          completed_at: string | null
          created_at: string
          current_day: number
          delivery_hour: number
          delivery_timezone: string
          id: string
          intention: string
          last_inactivity_nudge_sent_at: string | null
          last_path_push_sent_at: string | null
          notification_cycle: number
          prolonged_silence_nudge_sent: string | null
          started_at: string
          status: string
          user_id: string
        }
        Insert: {
          arc_plan: Json
          completed_at?: string | null
          created_at?: string
          current_day?: number
          delivery_hour?: number
          delivery_timezone: string
          id?: string
          intention: string
          last_inactivity_nudge_sent_at?: string | null
          last_path_push_sent_at?: string | null
          notification_cycle: number
          prolonged_silence_nudge_sent?: string | null
          started_at?: string
          status?: string
          user_id: string
        }
        Update: {
          arc_plan?: Json
          completed_at?: string | null
          created_at?: string
          current_day?: number
          delivery_hour?: number
          delivery_timezone?: string
          id?: string
          intention?: string
          last_inactivity_nudge_sent_at?: string | null
          last_path_push_sent_at?: string | null
          notification_cycle?: number
          prolonged_silence_nudge_sent?: string | null
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      practice_group_reminders: {
        Row: {
          created_at: string | null
          id: string
          is_active: boolean | null
          recurrence_details: Json | null
          recurrence_type: string
          reflection_id: string
          scheduled_at: string
          status: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          recurrence_details?: Json | null
          recurrence_type: string
          reflection_id: string
          scheduled_at: string
          status?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          recurrence_details?: Json | null
          recurrence_type?: string
          reflection_id?: string
          scheduled_at?: string
          status?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_group_reminders_reflection_id_fkey"
            columns: ["reflection_id"]
            isOneToOne: true
            referencedRelation: "reflections"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_progress: {
        Row: {
          completed_at: string
          completion_count: number
          created_at: string | null
          first_completed_at: string
          id: string
          is_released: boolean
          practice_index: number
          reflection_id: string
          released_at: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          completed_at?: string
          completion_count?: number
          created_at?: string | null
          first_completed_at?: string
          id?: string
          is_released?: boolean
          practice_index: number
          reflection_id: string
          released_at?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          completed_at?: string
          completion_count?: number
          created_at?: string | null
          first_completed_at?: string
          id?: string
          is_released?: boolean
          practice_index?: number
          reflection_id?: string
          released_at?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_progress_reflection_id_fkey"
            columns: ["reflection_id"]
            isOneToOne: false
            referencedRelation: "reflections"
            referencedColumns: ["id"]
          },
        ]
      }
      reflection_audio: {
        Row: {
          bridge_audio_url: string | null
          created_at: string | null
          generated_at: string | null
          id: string
          merged_audio_url: string | null
          reflection_id: string
          voice_id: string
        }
        Insert: {
          bridge_audio_url?: string | null
          created_at?: string | null
          generated_at?: string | null
          id?: string
          merged_audio_url?: string | null
          reflection_id: string
          voice_id: string
        }
        Update: {
          bridge_audio_url?: string | null
          created_at?: string | null
          generated_at?: string | null
          id?: string
          merged_audio_url?: string | null
          reflection_id?: string
          voice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reflection_audio_reflection_id_fkey"
            columns: ["reflection_id"]
            isOneToOne: false
            referencedRelation: "reflections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reflection_audio_voice_id_fkey"
            columns: ["voice_id"]
            isOneToOne: false
            referencedRelation: "voices"
            referencedColumns: ["id"]
          },
        ]
      }
      reflections: {
        Row: {
          audio_url: string | null
          bridge_audio_url: string | null
          bridge_text: string | null
          canonical_ref: string | null
          created_at: string | null
          daily_practice: string | null
          generation_time_ms: number | null
          id: string
          is_finished_reading: boolean
          is_viewed: boolean | null
          journey_completed: boolean | null
          journey_day: number | null
          path_id: string | null
          practice_day_0: string | null
          practice_day_1: string | null
          practice_day_2: string | null
          practices_theme: string | null
          reflection_text: string | null
          sharing_id: string | null
          similarity: number | null
          spark_blessing: string | null
          spark_blessings: string[] | null
          status: string | null
          status_updated_at: string | null
          story_audio_url: string | null
          story_content: string | null
          story_id: string | null
          story_title: string | null
          themes: string[]
          updated_at: string | null
          user_id: string
          voice_id: string | null
        }
        Insert: {
          audio_url?: string | null
          bridge_audio_url?: string | null
          bridge_text?: string | null
          canonical_ref?: string | null
          created_at?: string | null
          daily_practice?: string | null
          generation_time_ms?: number | null
          id?: string
          is_finished_reading?: boolean
          is_viewed?: boolean | null
          journey_completed?: boolean | null
          journey_day?: number | null
          path_id?: string | null
          practice_day_0?: string | null
          practice_day_1?: string | null
          practice_day_2?: string | null
          practices_theme?: string | null
          reflection_text?: string | null
          sharing_id?: string | null
          similarity?: number | null
          spark_blessing?: string | null
          spark_blessings?: string[] | null
          status?: string | null
          status_updated_at?: string | null
          story_audio_url?: string | null
          story_content?: string | null
          story_id?: string | null
          story_title?: string | null
          themes?: string[]
          updated_at?: string | null
          user_id: string
          voice_id?: string | null
        }
        Update: {
          audio_url?: string | null
          bridge_audio_url?: string | null
          bridge_text?: string | null
          canonical_ref?: string | null
          created_at?: string | null
          daily_practice?: string | null
          generation_time_ms?: number | null
          id?: string
          is_finished_reading?: boolean
          is_viewed?: boolean | null
          journey_completed?: boolean | null
          journey_day?: number | null
          path_id?: string | null
          practice_day_0?: string | null
          practice_day_1?: string | null
          practice_day_2?: string | null
          practices_theme?: string | null
          reflection_text?: string | null
          sharing_id?: string | null
          similarity?: number | null
          spark_blessing?: string | null
          spark_blessings?: string[] | null
          status?: string | null
          status_updated_at?: string | null
          story_audio_url?: string | null
          story_content?: string | null
          story_id?: string | null
          story_title?: string | null
          themes?: string[]
          updated_at?: string | null
          user_id?: string
          voice_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reflections_path_id_fkey"
            columns: ["path_id"]
            isOneToOne: false
            referencedRelation: "paths"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reflections_sharing_id_fkey"
            columns: ["sharing_id"]
            isOneToOne: false
            referencedRelation: "sharings"
            referencedColumns: ["id"]
          },
        ]
      }
      share_events: {
        Row: {
          created_at: string
          id: string
          onelink_url: string
          share_channel: string | null
          sharer_user_id: string
          spark_id: string
          spark_text: string
        }
        Insert: {
          created_at?: string
          id?: string
          onelink_url: string
          share_channel?: string | null
          sharer_user_id: string
          spark_id: string
          spark_text: string
        }
        Update: {
          created_at?: string
          id?: string
          onelink_url?: string
          share_channel?: string | null
          sharer_user_id?: string
          spark_id?: string
          spark_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "share_events_spark_id_fkey"
            columns: ["spark_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      sharings: {
        Row: {
          created_at: string | null
          encrypted_text: string | null
          encryption_nonce: string | null
          id: string
          processing_type: string | null
          status: string | null
          text: string | null
          themes: string[] | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          encrypted_text?: string | null
          encryption_nonce?: string | null
          id?: string
          processing_type?: string | null
          status?: string | null
          text?: string | null
          themes?: string[] | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          encrypted_text?: string | null
          encryption_nonce?: string | null
          id?: string
          processing_type?: string | null
          status?: string | null
          text?: string | null
          themes?: string[] | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sharings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      stories: {
        Row: {
          audio_urls: Json | null
          canonical_ref: string | null
          core_insight: string
          created_at: string | null
          embedding: string | null
          id: string
          matching_keywords: string
          spark_of_light: Json
          status: string | null
          story_enriched: string
          texture: Json
          theme_tags: Json
          title: string
          translations: Json
          uid: string
          updated_at: string | null
        }
        Insert: {
          audio_urls?: Json | null
          canonical_ref?: string | null
          core_insight: string
          created_at?: string | null
          embedding?: string | null
          id?: string
          matching_keywords: string
          spark_of_light?: Json
          status?: string | null
          story_enriched: string
          texture?: Json
          theme_tags?: Json
          title: string
          translations?: Json
          uid: string
          updated_at?: string | null
        }
        Update: {
          audio_urls?: Json | null
          canonical_ref?: string | null
          core_insight?: string
          created_at?: string | null
          embedding?: string | null
          id?: string
          matching_keywords?: string
          spark_of_light?: Json
          status?: string | null
          story_enriched?: string
          texture?: Json
          theme_tags?: Json
          title?: string
          translations?: Json
          uid?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      story_feedback: {
        Row: {
          completion_type: string
          created_at: string
          feedback_text: string | null
          id: string
          rating: number
          reflection_id: string | null
          story_id: string | null
          user_id: string
        }
        Insert: {
          completion_type: string
          created_at?: string
          feedback_text?: string | null
          id?: string
          rating: number
          reflection_id?: string | null
          story_id?: string | null
          user_id: string
        }
        Update: {
          completion_type?: string
          created_at?: string
          feedback_text?: string | null
          id?: string
          rating?: number
          reflection_id?: string | null
          story_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_feedback_reflection_id_fkey"
            columns: ["reflection_id"]
            isOneToOne: false
            referencedRelation: "reflections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_feedback_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      streaks: {
        Row: {
          created_at: string | null
          current_streak: number | null
          id: string
          last_check_in_date: string | null
          longest_streak: number | null
          streak_start_date: string | null
          total_check_ins: number | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          current_streak?: number | null
          id?: string
          last_check_in_date?: string | null
          longest_streak?: number | null
          streak_start_date?: string | null
          total_check_ins?: number | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          current_streak?: number | null
          id?: string
          last_check_in_date?: string | null
          longest_streak?: number | null
          streak_start_date?: string | null
          total_check_ins?: number | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      subscription_events: {
        Row: {
          access_state: string | null
          access_valid_until: string | null
          aliases: string[] | null
          app_id: string | null
          app_user_id: string
          cancel_at_period_end: boolean | null
          cancellation_reason: string | null
          commission_percentage: number | null
          country_code: string | null
          created_at: string | null
          currency: string | null
          current_period_end: string | null
          current_period_start: string | null
          entitlement_id: string | null
          entitlement_ids: string[] | null
          environment: string | null
          event_timestamp: string | null
          experiments: Json | null
          expiration_at: string | null
          expiration_reason: string | null
          id: string
          is_family_share: boolean | null
          is_trial_conversion: boolean | null
          offer_code: string | null
          ordering_key: string | null
          original_app_user_id: string
          original_transaction_id: string | null
          payload: Json
          payment_state: string | null
          period_type: string | null
          presented_offering_id: string | null
          price: number | null
          price_in_purchased_currency: number | null
          processed_at: string | null
          product_id: string | null
          purchased_at: string | null
          renewal_state: string | null
          revenuecat_event_id: string | null
          revenuecat_event_type: string
          store: string | null
          subscriber_attributes: Json | null
          takehome_percentage: number | null
          tax_percentage: number | null
          tier: string | null
          transaction_id: string | null
          transferred_from_user_ids: string[] | null
          trial_end: string | null
          trial_start: string | null
          user_id: string | null
        }
        Insert: {
          access_state?: string | null
          access_valid_until?: string | null
          aliases?: string[] | null
          app_id?: string | null
          app_user_id: string
          cancel_at_period_end?: boolean | null
          cancellation_reason?: string | null
          commission_percentage?: number | null
          country_code?: string | null
          created_at?: string | null
          currency?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          entitlement_id?: string | null
          entitlement_ids?: string[] | null
          environment?: string | null
          event_timestamp?: string | null
          experiments?: Json | null
          expiration_at?: string | null
          expiration_reason?: string | null
          id?: string
          is_family_share?: boolean | null
          is_trial_conversion?: boolean | null
          offer_code?: string | null
          ordering_key?: string | null
          original_app_user_id: string
          original_transaction_id?: string | null
          payload: Json
          payment_state?: string | null
          period_type?: string | null
          presented_offering_id?: string | null
          price?: number | null
          price_in_purchased_currency?: number | null
          processed_at?: string | null
          product_id?: string | null
          purchased_at?: string | null
          renewal_state?: string | null
          revenuecat_event_id?: string | null
          revenuecat_event_type: string
          store?: string | null
          subscriber_attributes?: Json | null
          takehome_percentage?: number | null
          tax_percentage?: number | null
          tier?: string | null
          transaction_id?: string | null
          transferred_from_user_ids?: string[] | null
          trial_end?: string | null
          trial_start?: string | null
          user_id?: string | null
        }
        Update: {
          access_state?: string | null
          access_valid_until?: string | null
          aliases?: string[] | null
          app_id?: string | null
          app_user_id?: string
          cancel_at_period_end?: boolean | null
          cancellation_reason?: string | null
          commission_percentage?: number | null
          country_code?: string | null
          created_at?: string | null
          currency?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          entitlement_id?: string | null
          entitlement_ids?: string[] | null
          environment?: string | null
          event_timestamp?: string | null
          experiments?: Json | null
          expiration_at?: string | null
          expiration_reason?: string | null
          id?: string
          is_family_share?: boolean | null
          is_trial_conversion?: boolean | null
          offer_code?: string | null
          ordering_key?: string | null
          original_app_user_id?: string
          original_transaction_id?: string | null
          payload?: Json
          payment_state?: string | null
          period_type?: string | null
          presented_offering_id?: string | null
          price?: number | null
          price_in_purchased_currency?: number | null
          processed_at?: string | null
          product_id?: string | null
          purchased_at?: string | null
          renewal_state?: string | null
          revenuecat_event_id?: string | null
          revenuecat_event_type?: string
          store?: string | null
          subscriber_attributes?: Json | null
          takehome_percentage?: number | null
          tax_percentage?: number | null
          tier?: string | null
          transaction_id?: string | null
          transferred_from_user_ids?: string[] | null
          trial_end?: string | null
          trial_start?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          access_state: string | null
          access_valid_until: string | null
          cancel_at_period_end: boolean | null
          created_at: string | null
          current_period_end: string
          current_period_start: string
          id: string
          ordering_key: string | null
          payment_state: string | null
          product_id: string
          renewal_state: string | null
          revenuecat_customer_id: string
          status: string
          tier: string
          trial_end: string | null
          trial_start: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          access_state?: string | null
          access_valid_until?: string | null
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end: string
          current_period_start: string
          id?: string
          ordering_key?: string | null
          payment_state?: string | null
          product_id: string
          renewal_state?: string | null
          revenuecat_customer_id: string
          status?: string
          tier: string
          trial_end?: string | null
          trial_start?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          access_state?: string | null
          access_valid_until?: string | null
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string
          current_period_start?: string
          id?: string
          ordering_key?: string | null
          payment_state?: string | null
          product_id?: string
          renewal_state?: string | null
          revenuecat_customer_id?: string
          status?: string
          tier?: string
          trial_end?: string | null
          trial_start?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      system_config: {
        Row: {
          key: string
          updated_at: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string | null
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string | null
          value?: Json
        }
        Relationships: []
      }
      time_override: {
        Row: {
          key: string
          override_time: string
        }
        Insert: {
          key: string
          override_time: string
        }
        Update: {
          key?: string
          override_time?: string
        }
        Relationships: []
      }
      tts_generation_jobs: {
        Row: {
          completed_at: string | null
          created_at: string | null
          current_story_id: string | null
          current_story_title: string | null
          error_log: Json | null
          failed_stories: number | null
          id: string
          last_heartbeat: string | null
          phase: number
          processed_stories: number | null
          skipped_stories: number | null
          started_at: string | null
          status: string
          total_characters: number | null
          total_cost: number | null
          total_stories: number | null
          updated_at: string | null
        }
        Insert: {
          completed_at?: string | null
          created_at?: string | null
          current_story_id?: string | null
          current_story_title?: string | null
          error_log?: Json | null
          failed_stories?: number | null
          id?: string
          last_heartbeat?: string | null
          phase?: number
          processed_stories?: number | null
          skipped_stories?: number | null
          started_at?: string | null
          status?: string
          total_characters?: number | null
          total_cost?: number | null
          total_stories?: number | null
          updated_at?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string | null
          current_story_id?: string | null
          current_story_title?: string | null
          error_log?: Json | null
          failed_stories?: number | null
          id?: string
          last_heartbeat?: string | null
          phase?: number
          processed_stories?: number | null
          skipped_stories?: number | null
          started_at?: string | null
          status?: string
          total_characters?: number | null
          total_cost?: number | null
          total_stories?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      user_walkthrough_states: {
        Row: {
          created_at: string
          state: Json
          tab: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          state?: Json
          tab: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          state?: Json
          tab?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          apple_user_identifier: string | null
          boost_active: boolean | null
          boost_started_at: string | null
          challenges: string[] | null
          created_at: string | null
          email: string
          has_completed_first_share: boolean | null
          id: string
          identity: string | null
          identity_other: string | null
          is_new_user: boolean | null
          last_active_at: string | null
          last_boost_completed_at: string | null
          last_notification_sent: string | null
          name: string | null
          needs: string[] | null
          notification_slot: number
          onboarding_completed: boolean | null
          onboarding_started_at: string | null
          onboarding_step: number | null
          push_enabled: boolean
          push_token: string | null
          reflection_notifications_enabled: boolean
          sharing_preference: string | null
          timezone: string | null
          updated_at: string | null
          voice_preference: string | null
        }
        Insert: {
          apple_user_identifier?: string | null
          boost_active?: boolean | null
          boost_started_at?: string | null
          challenges?: string[] | null
          created_at?: string | null
          email: string
          has_completed_first_share?: boolean | null
          id: string
          identity?: string | null
          identity_other?: string | null
          is_new_user?: boolean | null
          last_active_at?: string | null
          last_boost_completed_at?: string | null
          last_notification_sent?: string | null
          name?: string | null
          needs?: string[] | null
          notification_slot?: number
          onboarding_completed?: boolean | null
          onboarding_started_at?: string | null
          onboarding_step?: number | null
          push_enabled?: boolean
          push_token?: string | null
          reflection_notifications_enabled?: boolean
          sharing_preference?: string | null
          timezone?: string | null
          updated_at?: string | null
          voice_preference?: string | null
        }
        Update: {
          apple_user_identifier?: string | null
          boost_active?: boolean | null
          boost_started_at?: string | null
          challenges?: string[] | null
          created_at?: string | null
          email?: string
          has_completed_first_share?: boolean | null
          id?: string
          identity?: string | null
          identity_other?: string | null
          is_new_user?: boolean | null
          last_active_at?: string | null
          last_boost_completed_at?: string | null
          last_notification_sent?: string | null
          name?: string | null
          needs?: string[] | null
          notification_slot?: number
          onboarding_completed?: boolean | null
          onboarding_started_at?: string | null
          onboarding_step?: number | null
          push_enabled?: boolean
          push_token?: string | null
          reflection_notifications_enabled?: boolean
          sharing_preference?: string | null
          timezone?: string | null
          updated_at?: string | null
          voice_preference?: string | null
        }
        Relationships: []
      }
      voices: {
        Row: {
          created_at: string | null
          elevenlabs_id: string
          gender: string | null
          id: string
          meaning: string | null
          name: string
          sample_url: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          elevenlabs_id: string
          gender?: string | null
          id?: string
          meaning?: string | null
          name: string
          sample_url?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          elevenlabs_id?: string
          gender?: string | null
          id?: string
          meaning?: string | null
          name?: string
          sample_url?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      affiliate_event_totals: {
        Row: {
          affiliate_id: string | null
          clicks: number | null
          installs: number | null
          subscriptions: number | null
          total_commission: number | null
          total_revenue: number | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_events_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_links_with_stats: {
        Row: {
          affiliate_id: string | null
          appsflyer_shortlink_id: string | null
          campaign_name: string | null
          channel: string | null
          clicks: number | null
          created_at: string | null
          id: string | null
          installs: number | null
          last_shared_at: string | null
          notes: string | null
          shortlink_url: string | null
          subscribers: number | null
        }
        Relationships: [
          {
            foreignKeyName: "campaign_links_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "affiliates"
            referencedColumns: ["id"]
          },
        ]
      }
      recent_batch_runs: {
        Row: {
          batches_created: number | null
          duration_ms: number | null
          error_count: number | null
          reflections_created: number | null
          run_timestamp: string | null
          sharings_batched: number | null
          users_due: number | null
        }
        Relationships: []
      }
      subscription_access_view: {
        Row: {
          access_state: string | null
          access_until: string | null
          access_valid_until: string | null
          cancel_at_period_end: boolean | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          enforced_access_state: string | null
          has_access: boolean | null
          id: string | null
          ordering_key: string | null
          payment_state: string | null
          product_id: string | null
          renewal_state: string | null
          revenuecat_customer_id: string | null
          status: string | null
          tier: string | null
          trial_end: string | null
          trial_start: string | null
          updated_at: string | null
          user_id: string | null
        }
        Relationships: []
      }
      subscription_event_latest_snapshot: {
        Row: {
          access_state: string | null
          access_valid_until: string | null
          app_user_id: string | null
          cancel_at_period_end: boolean | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          event_timestamp: string | null
          id: string | null
          ordering_key: string | null
          original_app_user_id: string | null
          payment_state: string | null
          product_id: string | null
          renewal_state: string | null
          revenuecat_event_id: string | null
          revenuecat_event_type: string | null
          tier: string | null
          transferred_from_user_ids: string[] | null
          trial_end: string | null
          trial_start: string | null
          user_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      apply_affiliate_tier_logic: { Args: never; Returns: undefined }
      apply_subscription_update: {
        Args: {
          p_access_state: string
          p_access_valid_until: string
          p_cancel_at_period_end: boolean
          p_current_period_end: string
          p_current_period_start: string
          p_ordering_key: string
          p_payment_state: string
          p_product_id: string
          p_renewal_state: string
          p_revenuecat_customer_id: string
          p_tier: string
          p_transfer_expiry?: string
          p_transfer_user_ids?: string[]
          p_trial_end: string
          p_trial_start: string
          p_updated_at: string
          p_user_id: string
        }
        Returns: {
          applied: boolean
          reason: string
        }[]
      }
      can_user_share: {
        Args: { p_user_id: string }
        Returns: {
          can_share: boolean
          days_remaining: number
          is_preparing: boolean
          last_reflection_at: string
          queued_count: number
        }[]
      }
      can_user_share_test: {
        Args: { p_user_id: string }
        Returns: {
          can_share: boolean
          days_remaining: number
          is_preparing: boolean
          last_reflection_at: string
          queued_count: number
        }[]
      }
      check_user_subscription: {
        Args: { p_user_id: string }
        Returns: {
          expires_at: string
          is_valid: boolean
          status: string
          tier: string
          trial_end: string
        }[]
      }
      cleanup_stuck_batch_jobs: {
        Args: never
        Returns: {
          anthropic_batch_id: string
          cleaned_job_id: string
          stuck_duration: string
        }[]
      }
      clear_time_override: { Args: never; Returns: undefined }
      debug_batch_job_items: {
        Args: never
        Returns: {
          batch_job_id: string
          created_at: string
          error_message: string
          id: string
          sharing_id: string
          status: string
        }[]
      }
      extract_affiliate_attr: {
        Args: { attrs: Json; keys: string[] }
        Returns: string
      }
      get_affiliate_dashboard_metrics:
        | {
            Args: { p_affiliate_id: string }
            Returns: {
              clicks: number
              installs: number
              last_activity: string
              pending_payout: number
              subscribers: number
              total_commission: number
              total_revenue: number
              unpaid_commission: number
            }[]
          }
        | {
            Args: { p_affiliate_id: string; p_environments?: string[] }
            Returns: {
              clicks: number
              installs: number
              last_activity: string
              pending_payout: number
              subscribers: number
              total_commission: number
              total_revenue: number
              unpaid_commission: number
            }[]
          }
      get_current_time: { Args: never; Returns: string }
      get_failed_batch_items_for_retry: {
        Args: { p_max_retries?: number; p_retry_delay?: string }
        Returns: {
          batch_job_id: string
          error_message: string
          id: string
          retry_count: number
          sharing_id: string
          user_id: string
        }[]
      }
      get_path_home_state: { Args: { p_user_id: string }; Returns: Json }
      get_practice_unlock_schedule: {
        Args: { p_reflection_created_at: string; p_user_id: string }
        Returns: {
          practice_index: number
          practice_name: string
          unlock_at: string
        }[]
      }
      get_queued_sharings: {
        Args: { p_user_id: string }
        Returns: {
          created_at: string
          encrypted_text: string
          encryption_nonce: string
          id: string
          text: string
          themes: string[]
          user_id: string
        }[]
      }
      get_users_due_for_reflection: {
        Args: { p_lookahead?: string }
        Returns: {
          is_boost_active: boolean
          last_reflection_at: string
          next_reflection_due: string
          queued_count: number
          user_id: string
        }[]
      }
      get_users_due_for_reflection_test: {
        Args: { p_lookahead?: string }
        Returns: {
          is_boost_active: boolean
          last_reflection_at: string
          next_reflection_due: string
          queued_count: number
          user_id: string
        }[]
      }
      get_users_with_queued_sharings: {
        Args: never
        Returns: {
          queued_count: number
          user_id: string
        }[]
      }
      log_affiliate_click_event:
        | {
            Args: {
              p_appsflyer_id?: string
              p_campaign?: string
              p_channel?: string
              p_event_type?: string
              p_media_source?: string
              p_slug: string
              p_spark_id?: string
              p_user_id?: string
            }
            Returns: string
          }
        | {
            Args: {
              p_appsflyer_id?: string
              p_campaign?: string
              p_channel?: string
              p_environment?: string
              p_event_type?: string
              p_media_source?: string
              p_slug: string
              p_spark_id?: string
              p_user_id?: string
            }
            Returns: string
          }
      mark_path_day_delivered: {
        Args: { p_day: number; p_hebrew_terms: Json; p_path_id: string }
        Returns: {
          arc_plan: Json
          completed_at: string | null
          created_at: string
          current_day: number
          delivery_hour: number
          delivery_timezone: string
          id: string
          intention: string
          last_inactivity_nudge_sent_at: string | null
          last_path_push_sent_at: string | null
          notification_cycle: number
          prolonged_silence_nudge_sent: string | null
          started_at: string
          status: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "paths"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      match_path_stories: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          canonical_ref: string
          core_insight: string
          similarity: number
          texture: Json
          title: string
          uid: string
        }[]
      }
      match_stories: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          audio_urls: Json
          canonical_ref: string
          content: string
          id: string
          similarity: number
          title: string
        }[]
      }
      match_stories_by_themes: {
        Args: { match_count?: number; search_themes: string[] }
        Returns: {
          emotional_tags: string[]
          id: string
          source: string
          story_text: string
          teaching: string
          theme_overlap: number
          themes: string[]
          title: string
        }[]
      }
      move_to_dead_letter_queue: {
        Args: { p_batch_item_id: string; p_failure_reason: string }
        Returns: undefined
      }
      notify_boost_expiry: { Args: { p_user_id: string }; Returns: undefined }
      refresh_affiliate_rolling_revenue: { Args: never; Returns: undefined }
      replay_subscriptions_from_events: {
        Args: { p_user_id?: string }
        Returns: number
      }
      set_time_override: { Args: { p_time: string }; Returns: undefined }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      unlock_pending_practices_on_boost_activation: {
        Args: { p_user_id: string }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

