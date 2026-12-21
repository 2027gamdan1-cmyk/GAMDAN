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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      _text_length_limits: {
        Row: {
          column_name: string
          max_length: number
          table_name: string
        }
        ComputedFields: never
        Insert: {
          column_name: string
          max_length: number
          table_name: string
        }
        Update: {
          column_name?: string
          max_length?: number
          table_name?: string
        }
        Relationships: []
      }
      accounts: {
        Row: {
          allow_posting: boolean
          code: string
          company_id: string
          created_at: string
          currency_code: string
          deleted_at: string | null
          id: string
          is_active: boolean
          is_system: boolean
          name_ar: string
          name_en: string | null
          parent_id: string | null
          type: string
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          allow_posting?: boolean
          code: string
          company_id: string
          created_at?: string
          currency_code?: string
          deleted_at?: string | null
          id?: string
          is_active?: boolean
          is_system?: boolean
          name_ar: string
          name_en?: string | null
          parent_id?: string | null
          type: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          allow_posting?: boolean
          code?: string
          company_id?: string
          created_at?: string
          currency_code?: string
          deleted_at?: string | null
          id?: string
          is_active?: boolean
          is_system?: boolean
          name_ar?: string
          name_en?: string | null
          parent_id?: string | null
          type?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_secrets: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      ai_part_lookup_cache: {
        Row: {
          alternatives: Json | null
          brand: string | null
          company_id: string | null
          created_at: string | null
          expires_at: string | null
          hit_count: number | null
          id: string
          image_url: string | null
          is_global: boolean
          part_number: string
          raw_response: Json | null
          source_sites: string[] | null
        }
        ComputedFields: never
        Insert: {
          alternatives?: Json | null
          brand?: string | null
          company_id?: string | null
          created_at?: string | null
          expires_at?: string | null
          hit_count?: number | null
          id?: string
          image_url?: string | null
          is_global?: boolean
          part_number: string
          raw_response?: Json | null
          source_sites?: string[] | null
        }
        Update: {
          alternatives?: Json | null
          brand?: string | null
          company_id?: string | null
          created_at?: string | null
          expires_at?: string | null
          hit_count?: number | null
          id?: string
          image_url?: string | null
          is_global?: boolean
          part_number?: string
          raw_response?: Json | null
          source_sites?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_ai_cache_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_request_log: {
        Row: {
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage_logs: {
        Row: {
          company_id: string | null
          completion_tokens: number | null
          cost_estimate: number | null
          created_at: string | null
          error_type: string | null
          id: string
          is_success: boolean | null
          latency_ms: number | null
          model: string
          prompt_tokens: number | null
          task_type: string
          total_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          completion_tokens?: number | null
          cost_estimate?: number | null
          created_at?: string | null
          error_type?: string | null
          id?: string
          is_success?: boolean | null
          latency_ms?: number | null
          model: string
          prompt_tokens?: number | null
          task_type: string
          total_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          company_id?: string | null
          completion_tokens?: number | null
          cost_estimate?: number | null
          created_at?: string | null
          error_type?: string | null
          id?: string
          is_success?: boolean | null
          latency_ms?: number | null
          model?: string
          prompt_tokens?: number | null
          task_type?: string
          total_tokens?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys_cache: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      api_rate_limits: {
        Row: {
          company_id: string
          endpoint: string
          id: string
          request_count: number | null
          updated_at: string
          window_start: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          endpoint: string
          id?: string
          request_count?: number | null
          updated_at?: string
          window_start?: string | null
        }
        Update: {
          company_id?: string
          endpoint?: string
          id?: string
          request_count?: number | null
          updated_at?: string
          window_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_rate_limits_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_items: {
        Row: {
          company_id: string
          counted_quantity: number | null
          created_at: string
          created_by: string | null
          expected_quantity: number
          id: string
          notes: string | null
          product_id: string
          session_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          counted_quantity?: number | null
          created_at?: string
          created_by?: string | null
          expected_quantity?: number
          id?: string
          notes?: string | null
          product_id: string
          session_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          counted_quantity?: number | null
          created_at?: string
          created_by?: string | null
          expected_quantity?: number
          id?: string
          notes?: string | null
          product_id?: string
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "audit_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "audit_items_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "audit_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_audit_items_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          company_id: string
          created_at: string
          details: Json | null
          entity: string
          entity_id: string | null
          id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          company_id: string
          created_at?: string
          details?: Json | null
          entity: string
          entity_id?: string | null
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          company_id?: string
          created_at?: string
          details?: Json | null
          entity?: string
          entity_id?: string | null
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs_archive: {
        Row: {
          action: string
          company_id: string
          created_at: string
          details: Json | null
          entity: string
          entity_id: string | null
          id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          company_id: string
          created_at?: string
          details?: Json | null
          entity: string
          entity_id?: string | null
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          company_id?: string
          created_at?: string
          details?: Json | null
          entity?: string
          entity_id?: string | null
          id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      audit_sessions: {
        Row: {
          company_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string
          id: string
          session_type: string
          status: string
          title: string
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by: string
          id?: string
          session_type?: string
          status?: string
          title: string
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          company_id?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          session_type?: string
          status?: string
          title?: string
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_sessions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_sessions_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_bypass_tokens: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      aws_root_keys: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      backup_configs: {
        Row: {
          auto_backup_enabled: boolean
          backup_frequency_hours: number
          company_id: string
          created_at: string
          google_drive_folder_id: string | null
          last_backup_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_backup_enabled?: boolean
          backup_frequency_hours?: number
          company_id: string
          created_at?: string
          google_drive_folder_id?: string | null
          last_backup_at?: string | null
          updated_at?: string
        }
        Update: {
          auto_backup_enabled?: boolean
          backup_frequency_hours?: number
          company_id?: string
          created_at?: string
          google_drive_folder_id?: string | null
          last_backup_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "backup_configs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      backup_logs: {
        Row: {
          backup_type: string
          company_id: string
          created_at: string
          error_message: string | null
          file_name: string | null
          file_size_bytes: number | null
          google_drive_link: string | null
          id: string
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          backup_type: string
          company_id: string
          created_at?: string
          error_message?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          google_drive_link?: string | null
          id?: string
          status?: string
          user_id?: string | null
        }
        Update: {
          backup_type?: string
          company_id?: string
          created_at?: string
          error_message?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          google_drive_link?: string | null
          id?: string
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "backup_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_edge_nodes: {
        Row: {
          branch_code: string
          branch_id: string
          company_id: string
          edge_version: string | null
          failed_outbox_count: number
          hostname: string | null
          id: string
          last_heartbeat_at: string
          last_mirror_sync_at: string | null
          memory_rss_mb: number | null
          mirror_parties_count: number
          mirror_products_count: number
          pending_outbox_count: number
          status: string
        }
        ComputedFields: never
        Insert: {
          branch_code: string
          branch_id: string
          company_id: string
          edge_version?: string | null
          failed_outbox_count?: number
          hostname?: string | null
          id?: string
          last_heartbeat_at?: string
          last_mirror_sync_at?: string | null
          memory_rss_mb?: number | null
          mirror_parties_count?: number
          mirror_products_count?: number
          pending_outbox_count?: number
          status?: string
        }
        Update: {
          branch_code?: string
          branch_id?: string
          company_id?: string
          edge_version?: string | null
          failed_outbox_count?: number
          hostname?: string | null
          id?: string
          last_heartbeat_at?: string
          last_mirror_sync_at?: string | null
          memory_rss_mb?: number | null
          mirror_parties_count?: number
          mirror_products_count?: number
          pending_outbox_count?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_edge_nodes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_edge_nodes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_notifications: {
        Row: {
          company_id: string
          created_at: string
          id: string
          is_read: boolean
          message: string
          target_branch_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          target_branch_id: string
          type: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          target_branch_id?: string
          type?: string
        }
        Relationships: []
      }
      branch_visibility_groups: {
        Row: {
          company_id: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_visibility_groups_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_visibility_members: {
        Row: {
          branch_id: string
          company_id: string
          group_id: string
          joined_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          company_id: string
          group_id: string
          joined_at?: string
        }
        Update: {
          branch_id?: string
          company_id?: string
          group_id?: string
          joined_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_visibility_members_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branch_visibility_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "branch_visibility_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          code: string | null
          company_id: string
          created_at: string
          email: string | null
          id: string
          integration_mode: string
          is_main: boolean | null
          name: string
          phone: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code?: string | null
          company_id: string
          created_at?: string
          email?: string | null
          id?: string
          integration_mode?: string
          is_main?: boolean | null
          name: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string | null
          company_id?: string
          created_at?: string
          email?: string | null
          id?: string
          integration_mode?: string
          is_main?: boolean | null
          name?: string
          phone?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      cashboxes: {
        Row: {
          account_id: string | null
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          id: string
          is_active: boolean
          name: string
          opening_balance: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          is_active?: boolean
          name: string
          opening_balance?: number
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          is_active?: boolean
          name?: string
          opening_balance?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cashboxes_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashboxes_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashboxes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashboxes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cashboxes_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      chat_channel_members: {
        Row: {
          channel_id: string
          id: string
          joined_at: string
          last_read_message_id: string | null
          left_at: string | null
          muted_until: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          id?: string
          joined_at?: string
          last_read_message_id?: string | null
          left_at?: string | null
          muted_until?: string | null
          role?: string
          user_id: string
        }
        Update: {
          channel_id?: string
          id?: string
          joined_at?: string
          last_read_message_id?: string | null
          left_at?: string | null
          muted_until?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_channel_members_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_channel_members_user_id_profiles_fk"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_channel_members_user_id_profiles_fk"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_channels: {
        Row: {
          archived_at: string | null
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_private: boolean
          name: string
          reference_id: string | null
          reference_type: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_private?: boolean
          name: string
          reference_id?: string | null
          reference_type?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_private?: boolean
          name?: string
          reference_id?: string | null
          reference_type?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_channels_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_channels_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_channels_created_by_profiles_fk"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_channels_created_by_profiles_fk"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_message_attachments: {
        Row: {
          company_id: string
          created_at: string
          file_name: string
          file_size: number
          id: string
          message_id: string
          mime_type: string
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          file_name: string
          file_size?: number
          id?: string
          message_id: string
          mime_type?: string
          storage_path: string
          uploaded_by?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          file_name?: string
          file_size?: number
          id?: string
          message_id?: string
          mime_type?: string
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_message_attachments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_attachments_uploaded_by_profiles_fk"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_attachments_uploaded_by_profiles_fk"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_message_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          message_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          message_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          message_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_reactions_user_id_profiles_fk"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_reactions_user_id_profiles_fk"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          channel_id: string
          client_message_id: string | null
          content: string
          created_at: string
          deleted_at: string | null
          edited_at: string | null
          id: string
          message_type: string
          metadata: NonNullable<Json>
          pinned_at: string | null
          pinned_by: string | null
          reply_to_id: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          client_message_id?: string | null
          content?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          message_type?: string
          metadata?: NonNullable<Json>
          pinned_at?: string | null
          pinned_by?: string | null
          reply_to_id?: string | null
          sender_id?: string
        }
        Update: {
          channel_id?: string
          client_message_id?: string | null
          content?: string
          created_at?: string
          deleted_at?: string | null
          edited_at?: string | null
          id?: string
          message_type?: string
          metadata?: NonNullable<Json>
          pinned_at?: string | null
          pinned_by?: string | null
          reply_to_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "chat_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_id_profiles_fk"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_id_profiles_fk"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          address: string | null
          base_currency: string
          created_at: string
          id: string
          is_active: boolean
          is_tax_enabled: boolean | null
          logo_url: string | null
          name_ar: string
          name_en: string | null
          owner_id: string | null
          phone: string | null
          plan_id: string | null
          reconciliation_variance_tolerance: number | null
          subscription_status: string | null
          tax_number: string | null
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          base_currency?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_tax_enabled?: boolean | null
          logo_url?: string | null
          name_ar: string
          name_en?: string | null
          owner_id?: string | null
          phone?: string | null
          plan_id?: string | null
          reconciliation_variance_tolerance?: number | null
          subscription_status?: string | null
          tax_number?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          base_currency?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_tax_enabled?: boolean | null
          logo_url?: string | null
          name_ar?: string
          name_en?: string | null
          owner_id?: string | null
          phone?: string | null
          plan_id?: string | null
          reconciliation_variance_tolerance?: number | null
          subscription_status?: string | null
          tax_number?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_base_currency_fkey"
            columns: ["base_currency"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "companies_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      csp_reports: {
        Row: {
          blocked_uri: string | null
          column_number: number | null
          company_id: string | null
          disposition: string | null
          document_uri: string | null
          effective_directive: string | null
          id: number
          line_number: number | null
          original_policy: string | null
          raw_payload: NonNullable<Json>
          received_at: string
          referrer: string | null
          remote_addr: string | null
          script_sample: string | null
          source_file: string | null
          status_code: number | null
          user_agent: string | null
          user_id: string | null
          violated_directive: string | null
        }
        ComputedFields: never
        Insert: {
          blocked_uri?: string | null
          column_number?: number | null
          company_id?: string | null
          disposition?: string | null
          document_uri?: string | null
          effective_directive?: string | null
          id?: number
          line_number?: number | null
          original_policy?: string | null
          raw_payload: NonNullable<Json>
          received_at?: string
          referrer?: string | null
          remote_addr?: string | null
          script_sample?: string | null
          source_file?: string | null
          status_code?: number | null
          user_agent?: string | null
          user_id?: string | null
          violated_directive?: string | null
        }
        Update: {
          blocked_uri?: string | null
          column_number?: number | null
          company_id?: string | null
          disposition?: string | null
          document_uri?: string | null
          effective_directive?: string | null
          id?: number
          line_number?: number | null
          original_policy?: string | null
          raw_payload?: NonNullable<Json>
          received_at?: string
          referrer?: string | null
          remote_addr?: string | null
          script_sample?: string | null
          source_file?: string | null
          status_code?: number | null
          user_agent?: string | null
          user_id?: string | null
          violated_directive?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "csp_reports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      csp_reports_daily: {
        Row: {
          by_directive: NonNullable<Json>
          day: string
          last_updated_at: string
          top_blocked_uri: string | null
          top_directive: string | null
          total_reports: number
          unique_violations: number
        }
        ComputedFields: never
        Insert: {
          by_directive?: NonNullable<Json>
          day: string
          last_updated_at?: string
          top_blocked_uri?: string | null
          top_directive?: string | null
          total_reports?: number
          unique_violations?: number
        }
        Update: {
          by_directive?: NonNullable<Json>
          day?: string
          last_updated_at?: string
          top_blocked_uri?: string | null
          top_directive?: string | null
          total_reports?: number
          unique_violations?: number
        }
        Relationships: []
      }
      customer_activities: {
        Row: {
          activity_type: string
          assigned_to: string | null
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          description: string | null
          duration_minutes: number | null
          id: string
          outcome: string | null
          priority: string | null
          scheduled_at: string | null
          status: string | null
          subject: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          activity_type: string
          assigned_to?: string | null
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          description?: string | null
          duration_minutes?: number | null
          id?: string
          outcome?: string | null
          priority?: string | null
          scheduled_at?: string | null
          status?: string | null
          subject: string
          updated_at?: string | null
        }
        Update: {
          activity_type?: string
          assigned_to?: string | null
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          description?: string | null
          duration_minutes?: number | null
          id?: string
          outcome?: string | null
          priority?: string | null
          scheduled_at?: string | null
          status?: string | null
          subject?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_activities_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      customer_notes: {
        Row: {
          company_id: string
          content: string
          created_at: string
          created_by: string | null
          customer_id: string
          id: string
          is_important: boolean | null
          note_type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          content: string
          created_at?: string
          created_by?: string | null
          customer_id: string
          id?: string
          is_important?: boolean | null
          note_type?: string | null
          updated_at?: string | null
        }
        Update: {
          company_id?: string
          content?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string
          id?: string
          is_important?: boolean | null
          note_type?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_notes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_notes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_notes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_notes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_notes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      customer_tag_assignments: {
        Row: {
          assigned_at: string | null
          customer_id: string
          tag_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string | null
          customer_id: string
          tag_id: string
          updated_at?: string | null
        }
        Update: {
          assigned_at?: string | null
          customer_id?: string
          tag_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_tag_assignments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_tag_assignments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_tag_assignments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
          {
            foreignKeyName: "customer_tag_assignments_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "customer_tags"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_tags: {
        Row: {
          color: string | null
          company_id: string
          created_at: string
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          company_id: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          color?: string | null
          company_id?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_tags_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_reconciliations: {
        Row: {
          actual_cash_counted: number
          base_currency: string
          branch_id: string | null
          card_sales: number
          card_terminal_receipt_total: number
          card_variance: number
          cash_count_rates: NonNullable<Json>
          cash_denominations: NonNullable<Json>
          cash_disbursements: number
          cash_handed_to_owner: number
          cash_receipts: number
          cash_sales: number
          cash_variance: number
          closed_at: string
          closed_by: string
          company_id: string
          counted_from_denominations: boolean
          created_at: string
          credit_sales: number
          employee_breakdown: NonNullable<Json>
          expected_cash_in_drawer: number
          float_retained_for_tomorrow: number
          id: string
          is_locked: boolean
          notes: string | null
          opening_float: number
          petty_expenses_cash: number
          reconciliation_date: string
          returns_card: number
          returns_cash: number
          shift_number: number
          status: string
          total_sales: number
          transfer_sales: number
          updated_at: string
          variance_reason: string | null
        }
        ComputedFields: never
        Insert: {
          actual_cash_counted?: number
          base_currency?: string
          branch_id?: string | null
          card_sales?: number
          card_terminal_receipt_total?: number
          card_variance?: number
          cash_count_rates?: NonNullable<Json>
          cash_denominations?: NonNullable<Json>
          cash_disbursements?: number
          cash_handed_to_owner?: number
          cash_receipts?: number
          cash_sales?: number
          cash_variance?: number
          closed_at?: string
          closed_by: string
          company_id: string
          counted_from_denominations?: boolean
          created_at?: string
          credit_sales?: number
          employee_breakdown?: NonNullable<Json>
          expected_cash_in_drawer?: number
          float_retained_for_tomorrow?: number
          id?: string
          is_locked?: boolean
          notes?: string | null
          opening_float?: number
          petty_expenses_cash?: number
          reconciliation_date: string
          returns_card?: number
          returns_cash?: number
          shift_number?: number
          status?: string
          total_sales?: number
          transfer_sales?: number
          updated_at?: string
          variance_reason?: string | null
        }
        Update: {
          actual_cash_counted?: number
          base_currency?: string
          branch_id?: string | null
          card_sales?: number
          card_terminal_receipt_total?: number
          card_variance?: number
          cash_count_rates?: NonNullable<Json>
          cash_denominations?: NonNullable<Json>
          cash_disbursements?: number
          cash_handed_to_owner?: number
          cash_receipts?: number
          cash_sales?: number
          cash_variance?: number
          closed_at?: string
          closed_by?: string
          company_id?: string
          counted_from_denominations?: boolean
          created_at?: string
          credit_sales?: number
          employee_breakdown?: NonNullable<Json>
          expected_cash_in_drawer?: number
          float_retained_for_tomorrow?: number
          id?: string
          is_locked?: boolean
          notes?: string | null
          opening_float?: number
          petty_expenses_cash?: number
          reconciliation_date?: string
          returns_card?: number
          returns_cash?: number
          shift_number?: number
          status?: string
          total_sales?: number
          transfer_sales?: number
          updated_at?: string
          variance_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "daily_reconciliations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reconciliations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      debt_cadence_steps: {
        Row: {
          channel: string
          company_id: string
          created_at: string
          day_offset: number
          enabled: boolean
          id: string
          label: string
          step_key: string
          template_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          company_id: string
          created_at?: string
          day_offset: number
          enabled?: boolean
          id?: string
          label: string
          step_key: string
          template_name: string
          updated_at?: string
        }
        Update: {
          channel?: string
          company_id?: string
          created_at?: string
          day_offset?: number
          enabled?: boolean
          id?: string
          label?: string
          step_key?: string
          template_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_cadence_steps_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      debt_collector_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          collector_id: string
          company_id: string
          id: string
          is_active: boolean
          notes: string | null
          party_id: string
          priority: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          collector_id: string
          company_id: string
          id?: string
          is_active?: boolean
          notes?: string | null
          party_id: string
          priority?: string
          updated_at?: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          collector_id?: string
          company_id?: string
          id?: string
          is_active?: boolean
          notes?: string | null
          party_id?: string
          priority?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_collector_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_collector_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_collector_assignments_collector_id_fkey"
            columns: ["collector_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_collector_assignments_collector_id_fkey"
            columns: ["collector_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_collector_assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_collector_assignments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_collector_assignments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_collector_assignments_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      debt_followup_config: {
        Row: {
          auto_send_enabled: boolean
          branch_id: string | null
          company_id: string
          created_at: string
          critical_days: number
          daily_cap_per_party: number
          default_country_code: string
          due_soon_days: number
          id: string
          preferred_channel: string
          quiet_end_hour: number
          quiet_start_hour: number
          reminder_signature: string | null
          reminder_window_days: number
          stage_call_days: number
          stage_legal_days: number
          stage_visit_days: number
          updated_at: string
          whatsapp_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          auto_send_enabled?: boolean
          branch_id?: string | null
          company_id: string
          created_at?: string
          critical_days?: number
          daily_cap_per_party?: number
          default_country_code?: string
          due_soon_days?: number
          id?: string
          preferred_channel?: string
          quiet_end_hour?: number
          quiet_start_hour?: number
          reminder_signature?: string | null
          reminder_window_days?: number
          stage_call_days?: number
          stage_legal_days?: number
          stage_visit_days?: number
          updated_at?: string
          whatsapp_enabled?: boolean
        }
        Update: {
          auto_send_enabled?: boolean
          branch_id?: string | null
          company_id?: string
          created_at?: string
          critical_days?: number
          daily_cap_per_party?: number
          default_country_code?: string
          due_soon_days?: number
          id?: string
          preferred_channel?: string
          quiet_end_hour?: number
          quiet_start_hour?: number
          reminder_signature?: string | null
          reminder_window_days?: number
          stage_call_days?: number
          stage_legal_days?: number
          stage_visit_days?: number
          updated_at?: string
          whatsapp_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "debt_followup_config_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_followup_config_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      debt_message_log: {
        Row: {
          branch_id: string | null
          channel: string
          company_id: string
          created_at: string
          created_by: string | null
          delivery_status: string
          error_info: string | null
          id: string
          idempotency_key: string | null
          message_text: string
          party_id: string
          provider_message_id: string | null
          recipient: string | null
          related_entity_id: string | null
          related_entity_type: string | null
          sent_at: string | null
          status: string
          template_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          channel?: string
          company_id: string
          created_at?: string
          created_by?: string | null
          delivery_status?: string
          error_info?: string | null
          id?: string
          idempotency_key?: string | null
          message_text: string
          party_id: string
          provider_message_id?: string | null
          recipient?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          sent_at?: string | null
          status?: string
          template_id?: string | null
        }
        Update: {
          branch_id?: string | null
          channel?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          delivery_status?: string
          error_info?: string | null
          id?: string
          idempotency_key?: string | null
          message_text?: string
          party_id?: string
          provider_message_id?: string | null
          recipient?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          sent_at?: string | null
          status?: string
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "debt_message_log_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_message_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_message_log_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_message_log_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_message_log_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
          {
            foreignKeyName: "debt_message_log_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "debt_message_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      debt_message_templates: {
        Row: {
          body: string
          channel: string
          company_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          channel?: string
          company_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          body?: string
          channel?: string
          company_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_message_templates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      debt_opt_outs: {
        Row: {
          channel: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          party_id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          channel?: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          party_id: string
          reason?: string | null
        }
        Update: {
          channel?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          party_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "debt_opt_outs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_opt_outs_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_opt_outs_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_opt_outs_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      debt_payment_promises: {
        Row: {
          amount: number
          branch_id: string | null
          cancelled_at: string | null
          company_id: string
          completed_at: string | null
          created_at: string
          created_by: string | null
          currency_code: string
          id: string
          notes: string | null
          party_id: string
          promise_date: string
          reference_id: string | null
          reference_type: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id?: string | null
          cancelled_at?: string | null
          company_id: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          notes?: string | null
          party_id: string
          promise_date: string
          reference_id?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          branch_id?: string | null
          cancelled_at?: string | null
          company_id?: string
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          notes?: string | null
          party_id?: string
          promise_date?: string
          reference_id?: string | null
          reference_type?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_payment_promises_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_payment_promises_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_payment_promises_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_payment_promises_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_payment_promises_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      debt_reminder_queue: {
        Row: {
          attempts: number
          channel: string
          company_id: string
          created_at: string
          created_by: string | null
          error_info: string | null
          id: string
          idempotency_key: string | null
          message_text: string
          next_attempt_at: string
          party_id: string
          provider_message_id: string | null
          recipient: string | null
          sent_at: string | null
          status: string
          step_key: string | null
          template_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel?: string
          company_id: string
          created_at?: string
          created_by?: string | null
          error_info?: string | null
          id?: string
          idempotency_key?: string | null
          message_text: string
          next_attempt_at?: string
          party_id: string
          provider_message_id?: string | null
          recipient?: string | null
          sent_at?: string | null
          status?: string
          step_key?: string | null
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          channel?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          error_info?: string | null
          id?: string
          idempotency_key?: string | null
          message_text?: string
          next_attempt_at?: string
          party_id?: string
          provider_message_id?: string | null
          recipient?: string | null
          sent_at?: string | null
          status?: string
          step_key?: string | null
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "debt_reminder_queue_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_reminder_queue_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_reminder_queue_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "debt_reminder_queue_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      decrypted_passwords: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      efa_journal_map: {
        Row: {
          created_at: string | null
          entry_key: string
          je_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          entry_key: string
          je_id: string
        }
        Update: {
          created_at?: string | null
          entry_key?: string
          je_id?: string
        }
        Relationships: []
      }
      exchange_companies: {
        Row: {
          account_id: string | null
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          id: string
          is_active: boolean
          name: string
          opening_balance: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          is_active?: boolean
          name: string
          opening_balance?: number
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          is_active?: boolean
          name?: string
          opening_balance?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exchange_companies_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exchange_companies_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exchange_companies_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exchange_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rates: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          effective_date: string
          id: string
          rate_to_base: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code: string
          effective_date?: string
          id?: string
          rate_to_base?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          effective_date?: string
          id?: string
          rate_to_base?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exchange_rates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exchange_rates_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      expense_categories: {
        Row: {
          account_id: string | null
          branch_id: string | null
          category_group: string
          color: string | null
          company_id: string
          created_at: string
          default_amount: number | null
          default_currency: string | null
          deleted_at: string | null
          description: string | null
          id: string
          is_archived: boolean
          is_system: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          branch_id?: string | null
          category_group?: string
          color?: string | null
          company_id: string
          created_at?: string
          default_amount?: number | null
          default_currency?: string | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_archived?: boolean
          is_system?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          branch_id?: string | null
          category_group?: string
          color?: string | null
          company_id?: string
          created_at?: string
          default_amount?: number | null
          default_currency?: string | null
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_archived?: boolean
          is_system?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_categories_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_categories_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          branch_id: string | null
          category_id: string
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          deleted_at: string | null
          description: string
          exchange_rate: number
          expense_date: string
          frequency: string | null
          id: string
          idempotency_key: string | null
          is_chargeable_to_party: boolean
          is_recurring: boolean
          party_charge_direction: string | null
          party_id: string | null
          payment_method: string
          recurring_end_date: string | null
          status: string
          updated_at: string | null
          updated_by: string | null
          voucher_number: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          branch_id?: string | null
          category_id: string
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deleted_at?: string | null
          description: string
          exchange_rate?: number
          expense_date?: string
          frequency?: string | null
          id?: string
          idempotency_key?: string | null
          is_chargeable_to_party?: boolean
          is_recurring?: boolean
          party_charge_direction?: string | null
          party_id?: string | null
          payment_method?: string
          recurring_end_date?: string | null
          status?: string
          updated_at?: string | null
          updated_by?: string | null
          voucher_number?: string | null
        }
        Update: {
          amount?: number
          branch_id?: string | null
          category_id?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deleted_at?: string | null
          description?: string
          exchange_rate?: number
          expense_date?: string
          frequency?: string | null
          id?: string
          idempotency_key?: string | null
          is_chargeable_to_party?: boolean
          is_recurring?: boolean
          party_charge_direction?: string | null
          party_id?: string | null
          payment_method?: string
          recurring_end_date?: string | null
          status?: string
          updated_at?: string | null
          updated_by?: string | null
          voucher_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "expenses_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
          {
            foreignKeyName: "fk_expenses_company_branch"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_expenses_company_category"
            columns: ["company_id", "category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      external_cross_references: {
        Row: {
          cached_at: string | null
          company_id: string | null
          confidence: number | null
          evidence: string | null
          id: string
          match_quality: string
          provider: string
          source_number: string
          target_brand: string | null
          target_brand_id: number | null
          target_number: string
        }
        ComputedFields: never
        Insert: {
          cached_at?: string | null
          company_id?: string | null
          confidence?: number | null
          evidence?: string | null
          id?: string
          match_quality?: string
          provider: string
          source_number: string
          target_brand?: string | null
          target_brand_id?: number | null
          target_number: string
        }
        Update: {
          cached_at?: string | null
          company_id?: string | null
          confidence?: number | null
          evidence?: string | null
          id?: string
          match_quality?: string
          provider?: string
          source_number?: string
          target_brand?: string | null
          target_brand_id?: number | null
          target_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_cross_references_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      external_fitment_evidence: {
        Row: {
          company_id: string | null
          engine_code: string | null
          evidence_source: string | null
          evidence_text: string | null
          id: string
          make: string | null
          model: string | null
          normalized_number: string
          provider: string
          resolved_at: string | null
          status: string
          vin: string | null
          year: number | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          engine_code?: string | null
          evidence_source?: string | null
          evidence_text?: string | null
          id?: string
          make?: string | null
          model?: string | null
          normalized_number: string
          provider: string
          resolved_at?: string | null
          status?: string
          vin?: string | null
          year?: number | null
        }
        Update: {
          company_id?: string | null
          engine_code?: string | null
          evidence_source?: string | null
          evidence_text?: string | null
          id?: string
          make?: string | null
          model?: string | null
          normalized_number?: string
          provider?: string
          resolved_at?: string | null
          status?: string
          vin?: string | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "external_fitment_evidence_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          category: string | null
          created_at: string | null
          description_ar: string | null
          enabled_for_companies: Json | null
          enabled_for_plans: Json | null
          id: string
          is_beta: boolean | null
          is_enabled_globally: boolean | null
          key: string
          name_ar: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          description_ar?: string | null
          enabled_for_companies?: Json | null
          enabled_for_plans?: Json | null
          id?: string
          is_beta?: boolean | null
          is_enabled_globally?: boolean | null
          key: string
          name_ar: string
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          description_ar?: string | null
          enabled_for_companies?: Json | null
          enabled_for_plans?: Json | null
          id?: string
          is_beta?: boolean | null
          is_enabled_globally?: boolean | null
          key?: string
          name_ar?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      file_attachments: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          entity_id: string
          entity_type: string
          file_name: string
          file_size: number
          id: string
          mime_type: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          entity_id: string
          entity_type: string
          file_name: string
          file_size?: number
          id?: string
          mime_type?: string
          storage_path: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          entity_id?: string
          entity_type?: string
          file_name?: string
          file_size?: number
          id?: string
          mime_type?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "file_attachments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_account_balances: {
        Row: {
          account_id: string
          closing_balance: number | null
          company_id: string
          created_at: string | null
          credit_total: number | null
          debit_total: number | null
          fiscal_year: number
          id: string
          opening_balance: number | null
          period: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          closing_balance?: number | null
          company_id: string
          created_at?: string | null
          credit_total?: number | null
          debit_total?: number | null
          fiscal_year: number
          id?: string
          opening_balance?: number | null
          period: number
          updated_at?: string | null
        }
        Update: {
          account_id?: string
          closing_balance?: number | null
          company_id?: string
          created_at?: string | null
          credit_total?: number | null
          debit_total?: number | null
          fiscal_year?: number
          id?: string
          opening_balance?: number | null
          period?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_account_balances_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "fin_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_accounts: {
        Row: {
          account_type: Database["public"]["Enums"]["fin_account_type"]
          code: string
          company_id: string
          created_at: string | null
          currency_code: string | null
          deleted_at: string | null
          id: string
          is_active: boolean | null
          is_group: boolean | null
          name_ar: string
          name_en: string | null
          parent_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          account_type: Database["public"]["Enums"]["fin_account_type"]
          code: string
          company_id: string
          created_at?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          id?: string
          is_active?: boolean | null
          is_group?: boolean | null
          name_ar: string
          name_en?: string | null
          parent_id?: string | null
          updated_at?: string | null
        }
        Update: {
          account_type?: Database["public"]["Enums"]["fin_account_type"]
          code?: string
          company_id?: string
          created_at?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          id?: string
          is_active?: boolean | null
          is_group?: boolean | null
          name_ar?: string
          name_en?: string | null
          parent_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "fin_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_journal_entries: {
        Row: {
          company_id: string
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          journal_date: string
          journal_number: string
          posted_at: string | null
          posted_by: string | null
          reference_id: string | null
          reference_type: string | null
          status: Database["public"]["Enums"]["fin_journal_status"] | null
          total_credit: number | null
          total_debit: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          journal_date: string
          journal_number: string
          posted_at?: string | null
          posted_by?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: Database["public"]["Enums"]["fin_journal_status"] | null
          total_credit?: number | null
          total_debit?: number | null
          updated_at?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          journal_date?: string
          journal_number?: string
          posted_at?: string | null
          posted_by?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: Database["public"]["Enums"]["fin_journal_status"] | null
          total_credit?: number | null
          total_debit?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      fiscal_years: {
        Row: {
          closed_at: string | null
          company_id: string
          created_at: string
          end_date: string
          id: string
          is_closed: boolean
          name: string
          start_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          company_id: string
          created_at?: string
          end_date: string
          id?: string
          is_closed?: boolean
          name: string
          start_date: string
          updated_at?: string
        }
        Update: {
          closed_at?: string | null
          company_id?: string
          created_at?: string
          end_date?: string
          id?: string
          is_closed?: boolean
          name?: string
          start_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_years_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      fixed_asset_depreciations: {
        Row: {
          amount: number
          asset_id: string
          company_id: string
          created_at: string
          id: string
          journal_entry_id: string | null
          period_date: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          asset_id: string
          company_id: string
          created_at?: string
          id?: string
          journal_entry_id?: string | null
          period_date: string
        }
        Update: {
          amount?: number
          asset_id?: string
          company_id?: string
          created_at?: string
          id?: string
          journal_entry_id?: string | null
          period_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "fixed_asset_depreciations_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "fixed_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_asset_depreciations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_asset_depreciations_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "active_journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_asset_depreciations_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      fixed_assets: {
        Row: {
          accumulated_depr_account_id: string
          asset_account_id: string
          asset_code: string
          branch_id: string | null
          category: string
          company_id: string
          created_at: string
          deleted_at: string | null
          depreciation_expense_account_id: string
          depreciation_method: string
          id: string
          last_depreciation_date: string | null
          name: string
          notes: string | null
          purchase_cost: number
          purchase_date: string
          salvage_value: number
          status: string
          total_depreciated: number
          updated_at: string
          useful_life_months: number
        }
        ComputedFields: never
        Insert: {
          accumulated_depr_account_id: string
          asset_account_id: string
          asset_code: string
          branch_id?: string | null
          category?: string
          company_id: string
          created_at?: string
          deleted_at?: string | null
          depreciation_expense_account_id: string
          depreciation_method?: string
          id?: string
          last_depreciation_date?: string | null
          name: string
          notes?: string | null
          purchase_cost: number
          purchase_date: string
          salvage_value?: number
          status?: string
          total_depreciated?: number
          updated_at?: string
          useful_life_months: number
        }
        Update: {
          accumulated_depr_account_id?: string
          asset_account_id?: string
          asset_code?: string
          branch_id?: string | null
          category?: string
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          depreciation_expense_account_id?: string
          depreciation_method?: string
          id?: string
          last_depreciation_date?: string | null
          name?: string
          notes?: string | null
          purchase_cost?: number
          purchase_date?: string
          salvage_value?: number
          status?: string
          total_depreciated?: number
          updated_at?: string
          useful_life_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "fixed_assets_accumulated_depr_account_id_fkey"
            columns: ["accumulated_depr_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_assets_accumulated_depr_account_id_fkey"
            columns: ["accumulated_depr_account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_assets_asset_account_id_fkey"
            columns: ["asset_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_assets_asset_account_id_fkey"
            columns: ["asset_account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_assets_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_assets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_assets_depreciation_expense_account_id_fkey"
            columns: ["depreciation_expense_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixed_assets_depreciation_expense_account_id_fkey"
            columns: ["depreciation_expense_account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_adjustments: {
        Row: {
          adjustment_type: string
          amount: number
          approved_at: string | null
          approved_by: string | null
          calculation_id: string
          company_id: string
          created_at: string
          created_by: string
          id: string
          original_calculation_id: string | null
          reason: string
          status: string
        }
        ComputedFields: never
        Insert: {
          adjustment_type: string
          amount: number
          approved_at?: string | null
          approved_by?: string | null
          calculation_id: string
          company_id: string
          created_at?: string
          created_by: string
          id?: string
          original_calculation_id?: string | null
          reason: string
          status?: string
        }
        Update: {
          adjustment_type?: string
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          calculation_id?: string
          company_id?: string
          created_at?: string
          created_by?: string
          id?: string
          original_calculation_id?: string | null
          reason?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "adjustments_calc_company_fk"
            columns: ["company_id", "calculation_id"]
            isOneToOne: false
            referencedRelation: "incentive_calculations"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "incentive_adjustments_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_adjustments_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_adjustments_calculation_id_fkey"
            columns: ["calculation_id"]
            isOneToOne: false
            referencedRelation: "incentive_calculations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_adjustments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_adjustments_original_calculation_id_fkey"
            columns: ["original_calculation_id"]
            isOneToOne: false
            referencedRelation: "incentive_calculations"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_assignments: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          id: string
          plan_id: string
          status: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          effective_from: string
          effective_to?: string | null
          id?: string
          plan_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          plan_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "incentive_assignments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_assignments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_assignments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_assignments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_assignments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "incentive_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_assignments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_assignments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_calculation_lines: {
        Row: {
          base_amount: number
          calculated_amount: number
          calculation_id: string
          company_id: string
          created_at: string
          currency_code: string
          description: string | null
          id: string
          invoice_id: string | null
          invoice_line_id: string | null
          rate: number | null
          rule_id: string | null
          source_id: string | null
          source_type: string
          tier_id: string | null
        }
        ComputedFields: never
        Insert: {
          base_amount: number
          calculated_amount: number
          calculation_id: string
          company_id: string
          created_at?: string
          currency_code: string
          description?: string | null
          id?: string
          invoice_id?: string | null
          invoice_line_id?: string | null
          rate?: number | null
          rule_id?: string | null
          source_id?: string | null
          source_type: string
          tier_id?: string | null
        }
        Update: {
          base_amount?: number
          calculated_amount?: number
          calculation_id?: string
          company_id?: string
          created_at?: string
          currency_code?: string
          description?: string | null
          id?: string
          invoice_id?: string | null
          invoice_line_id?: string | null
          rate?: number | null
          rule_id?: string | null
          source_id?: string | null
          source_type?: string
          tier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calc_lines_calc_company_fk"
            columns: ["company_id", "calculation_id"]
            isOneToOne: false
            referencedRelation: "incentive_calculations"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_calculation_id_fkey"
            columns: ["calculation_id"]
            isOneToOne: false
            referencedRelation: "incentive_calculations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "v_invoice_currency_audit"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_invoice_line_id_fkey"
            columns: ["invoice_line_id"]
            isOneToOne: false
            referencedRelation: "invoice_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "incentive_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculation_lines_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "incentive_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_calculations: {
        Row: {
          adjustment_amount: number
          approved_at: string | null
          approved_by: string | null
          base_commission: number
          bonus_amount: number
          calculated_at: string | null
          calculated_by: string | null
          collected_amount: number
          collection_note: string | null
          company_id: string
          currency_code: string
          customer_count: number
          deduction_amount: number
          gross_profit: number
          gross_sales: number
          id: string
          invoice_count: number
          net_sales: number
          paid_at: string | null
          period_id: string
          plan_id: string
          status: string
          target_achievement_pct: number | null
          target_value: number | null
          total_commission: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          adjustment_amount?: number
          approved_at?: string | null
          approved_by?: string | null
          base_commission?: number
          bonus_amount?: number
          calculated_at?: string | null
          calculated_by?: string | null
          collected_amount?: number
          collection_note?: string | null
          company_id: string
          currency_code: string
          customer_count?: number
          deduction_amount?: number
          gross_profit?: number
          gross_sales?: number
          id?: string
          invoice_count?: number
          net_sales?: number
          paid_at?: string | null
          period_id: string
          plan_id: string
          status?: string
          target_achievement_pct?: number | null
          target_value?: number | null
          total_commission?: number
          user_id: string
        }
        Update: {
          adjustment_amount?: number
          approved_at?: string | null
          approved_by?: string | null
          base_commission?: number
          bonus_amount?: number
          calculated_at?: string | null
          calculated_by?: string | null
          collected_amount?: number
          collection_note?: string | null
          company_id?: string
          currency_code?: string
          customer_count?: number
          deduction_amount?: number
          gross_profit?: number
          gross_sales?: number
          id?: string
          invoice_count?: number
          net_sales?: number
          paid_at?: string | null
          period_id?: string
          plan_id?: string
          status?: string
          target_achievement_pct?: number | null
          target_value?: number | null
          total_commission?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calcs_period_company_fk"
            columns: ["company_id", "period_id"]
            isOneToOne: false
            referencedRelation: "incentive_periods"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "incentive_calculations_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculations_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculations_calculated_by_fkey"
            columns: ["calculated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculations_calculated_by_fkey"
            columns: ["calculated_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculations_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "incentive_calculations_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "incentive_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculations_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "incentive_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_calculations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_engineer_links: {
        Row: {
          allocation_pct: number
          allocation_status: string
          assigned_at: string
          assigned_by: string
          assignment_type: string
          company_id: string
          created_at: string
          id: string
          invoice_id: string
          reason: string | null
          source: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allocation_pct: number
          allocation_status?: string
          assigned_at?: string
          assigned_by: string
          assignment_type?: string
          company_id: string
          created_at?: string
          id?: string
          invoice_id: string
          reason?: string | null
          source?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          allocation_pct?: number
          allocation_status?: string
          assigned_at?: string
          assigned_by?: string
          assignment_type?: string
          company_id?: string
          created_at?: string
          id?: string
          invoice_id?: string
          reason?: string | null
          source?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "incentive_engineer_links_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_engineer_links_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_engineer_links_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_engineer_links_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_engineer_links_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_engineer_links_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "v_invoice_currency_audit"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_engineer_links_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_engineer_links_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "links_invoice_company_fk"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "links_invoice_company_fk"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      incentive_payments: {
        Row: {
          account_id: string | null
          accounting_transaction_id: string | null
          amount: number
          calculation_id: string
          company_id: string
          created_at: string
          created_by: string
          currency_code: string
          id: string
          notes: string | null
          payment_date: string
          payment_method: string
          reference: string | null
          reference_type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          accounting_transaction_id?: string | null
          amount: number
          calculation_id: string
          company_id: string
          created_at?: string
          created_by: string
          currency_code: string
          id?: string
          notes?: string | null
          payment_date: string
          payment_method: string
          reference?: string | null
          reference_type?: string | null
          user_id: string
        }
        Update: {
          account_id?: string | null
          accounting_transaction_id?: string | null
          amount?: number
          calculation_id?: string
          company_id?: string
          created_at?: string
          created_by?: string
          currency_code?: string
          id?: string
          notes?: string | null
          payment_date?: string
          payment_method?: string
          reference?: string | null
          reference_type?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "incentive_payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_payments_calculation_id_fkey"
            columns: ["calculation_id"]
            isOneToOne: false
            referencedRelation: "incentive_calculations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_payments_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "incentive_payments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_payments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_calc_company_fk"
            columns: ["company_id", "calculation_id"]
            isOneToOne: false
            referencedRelation: "incentive_calculations"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      incentive_pending_invoices: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string
          detected_at: string
          id: string
          invoice_id: string
          reason: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by: string
          detected_at?: string
          id?: string
          invoice_id: string
          reason?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string
          detected_at?: string
          id?: string
          invoice_id?: string
          reason?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incentive_pending_invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_pending_invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_pending_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_pending_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_pending_invoices_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_pending_invoices_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_pending_invoices_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "v_invoice_currency_audit"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_pending_invoices_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_pending_invoices_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pending_invoice_company_fk"
            columns: ["company_id", "invoice_id"]
            isOneToOne: true
            referencedRelation: "active_invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "pending_invoice_company_fk"
            columns: ["company_id", "invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      incentive_periods: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          branch_id: string | null
          calculated_at: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          fiscal_year_id: string | null
          id: string
          is_test_period: boolean
          locked_at: string | null
          locked_by: string | null
          paid_at: string | null
          paid_by: string | null
          period_end: string
          period_label: string
          period_start: string
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string | null
          calculated_at?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code: string
          fiscal_year_id?: string | null
          id?: string
          is_test_period?: boolean
          locked_at?: string | null
          locked_by?: string | null
          paid_at?: string | null
          paid_by?: string | null
          period_end: string
          period_label: string
          period_start: string
          state?: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string | null
          calculated_at?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          fiscal_year_id?: string | null
          id?: string
          is_test_period?: boolean
          locked_at?: string | null
          locked_by?: string | null
          paid_at?: string | null
          paid_by?: string | null
          period_end?: string
          period_label?: string
          period_start?: string
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incentive_periods_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "incentive_periods_fiscal_year_id_fkey"
            columns: ["fiscal_year_id"]
            isOneToOne: false
            referencedRelation: "fiscal_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_locked_by_fkey"
            columns: ["locked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_locked_by_fkey"
            columns: ["locked_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_periods_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_plans: {
        Row: {
          calculation_basis: string
          collection_mode: string
          company_id: string
          created_at: string
          created_by: string
          currency_code: string
          deleted_at: string | null
          description: string | null
          effective_from: string | null
          effective_to: string | null
          id: string
          name: string
          status: string
          tier_currency_code: string | null
          tier_method: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          calculation_basis: string
          collection_mode?: string
          company_id: string
          created_at?: string
          created_by: string
          currency_code: string
          deleted_at?: string | null
          description?: string | null
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          name: string
          status?: string
          tier_currency_code?: string | null
          tier_method?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calculation_basis?: string
          collection_mode?: string
          company_id?: string
          created_at?: string
          created_by?: string
          currency_code?: string
          deleted_at?: string | null
          description?: string | null
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          name?: string
          status?: string
          tier_currency_code?: string | null
          tier_method?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incentive_plans_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_plans_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_plans_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "incentive_plans_tier_currency_code_fkey"
            columns: ["tier_currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "incentive_plans_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_plans_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_rules: {
        Row: {
          calculation_method: string
          company_id: string
          conditions: Json | null
          created_at: string
          created_by: string
          deleted_at: string | null
          fixed_amount: number | null
          id: string
          is_active: boolean
          name: string
          plan_id: string
          priority: number
          rate: number | null
          rule_type: string
          threshold_max: number | null
          threshold_min: number | null
          tier_currency_code: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          calculation_method: string
          company_id: string
          conditions?: Json | null
          created_at?: string
          created_by: string
          deleted_at?: string | null
          fixed_amount?: number | null
          id?: string
          is_active?: boolean
          name: string
          plan_id: string
          priority?: number
          rate?: number | null
          rule_type: string
          threshold_max?: number | null
          threshold_min?: number | null
          tier_currency_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calculation_method?: string
          company_id?: string
          conditions?: Json | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          fixed_amount?: number | null
          id?: string
          is_active?: boolean
          name?: string
          plan_id?: string
          priority?: number
          rate?: number | null
          rule_type?: string
          threshold_max?: number | null
          threshold_min?: number | null
          tier_currency_code?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incentive_rules_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_rules_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "incentive_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_rules_tier_currency_code_fkey"
            columns: ["tier_currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "incentive_rules_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_rules_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_targets: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          id: string
          period_end: string
          period_start: string
          period_type: string
          status: string
          target_owner_id: string
          target_owner_type: string
          target_scope: string
          target_type: string
          target_value: number
          updated_at: string
          updated_by: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code: string
          id?: string
          period_end: string
          period_start: string
          period_type?: string
          status?: string
          target_owner_id: string
          target_owner_type: string
          target_scope: string
          target_type: string
          target_value: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          id?: string
          period_end?: string
          period_start?: string
          period_type?: string
          status?: string
          target_owner_id?: string
          target_owner_type?: string
          target_scope?: string
          target_type?: string
          target_value?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incentive_targets_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_targets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_targets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_targets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_targets_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "incentive_targets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_targets_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_targets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_targets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      incentive_tiers: {
        Row: {
          company_id: string
          created_at: string
          fixed_bonus: number | null
          from_amount: number
          id: string
          plan_id: string
          rate: number | null
          rule_id: string | null
          tier_currency_code: string
          tier_order: number
          to_amount: number | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          fixed_bonus?: number | null
          from_amount: number
          id?: string
          plan_id: string
          rate?: number | null
          rule_id?: string | null
          tier_currency_code: string
          tier_order: number
          to_amount?: number | null
        }
        Update: {
          company_id?: string
          created_at?: string
          fixed_bonus?: number | null
          from_amount?: number
          id?: string
          plan_id?: string
          rate?: number | null
          rule_id?: string | null
          tier_currency_code?: string
          tier_order?: number
          to_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "incentive_tiers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_tiers_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "incentive_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_tiers_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "incentive_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incentive_tiers_tier_currency_code_fkey"
            columns: ["tier_currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      intelligence_dispatch_logs: {
        Row: {
          channel: string
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          payload_summary: NonNullable<Json>
          recipient: string | null
          scope: string
          status: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          payload_summary?: NonNullable<Json>
          recipient?: string | null
          scope: string
          status?: string
        }
        Update: {
          channel?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          payload_summary?: NonNullable<Json>
          recipient?: string | null
          scope?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "intelligence_dispatch_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      interbranch_fulfillment_orders: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          dispatched_at: string | null
          dispatched_by: string | null
          fulfilling_branch_id: string
          fulfilling_warehouse_id: string
          id: string
          invoice_id: string
          invoice_item_id: string
          notes: string | null
          product_id: string
          quantity: number
          selling_branch_id: string
          status: string
          total_cost: number
          transfer_je_id: string | null
          unit_cost: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          dispatched_at?: string | null
          dispatched_by?: string | null
          fulfilling_branch_id: string
          fulfilling_warehouse_id: string
          id?: string
          invoice_id: string
          invoice_item_id: string
          notes?: string | null
          product_id: string
          quantity: number
          selling_branch_id: string
          status?: string
          total_cost?: number
          transfer_je_id?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          dispatched_at?: string | null
          dispatched_by?: string | null
          fulfilling_branch_id?: string
          fulfilling_warehouse_id?: string
          id?: string
          invoice_id?: string
          invoice_item_id?: string
          notes?: string | null
          product_id?: string
          quantity?: number
          selling_branch_id?: string
          status?: string
          total_cost?: number
          transfer_je_id?: string | null
          unit_cost?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interbranch_fulfillment_orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_fulfilling_branch_id_fkey"
            columns: ["fulfilling_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_fulfilling_warehouse_id_fkey"
            columns: ["fulfilling_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "v_invoice_currency_audit"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_invoice_item_id_fkey"
            columns: ["invoice_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_selling_branch_id_fkey"
            columns: ["selling_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_transfer_je_id_fkey"
            columns: ["transfer_je_id"]
            isOneToOne: false
            referencedRelation: "active_journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interbranch_fulfillment_orders_transfer_je_id_fkey"
            columns: ["transfer_je_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_agent_execution_logs: {
        Row: {
          agent_id: string
          company_id: string
          created_at: string
          decisions_generated: number
          duration_ms: number
          error_details: string | null
          id: string
          items_scanned: number
          job_id: string | null
          status: string
          summary: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          company_id: string
          created_at?: string
          decisions_generated?: number
          duration_ms?: number
          error_details?: string | null
          id?: string
          items_scanned?: number
          job_id?: string | null
          status: string
          summary?: string | null
        }
        Update: {
          agent_id?: string
          company_id?: string
          created_at?: string
          decisions_generated?: number
          duration_ms?: number
          error_details?: string | null
          id?: string
          items_scanned?: number
          job_id?: string | null
          status?: string
          summary?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_agent_execution_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_agent_execution_logs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "inv_autonomous_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_autonomous_jobs: {
        Row: {
          attempts: number
          company_id: string
          completed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          idempotency_key: string
          job_type: string
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          next_retry_at: string | null
          payload: NonNullable<Json>
          status: string
          timeout_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          company_id: string
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          idempotency_key: string
          job_type: string
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          next_retry_at?: string | null
          payload?: NonNullable<Json>
          status?: string
          timeout_at?: string | null
        }
        Update: {
          attempts?: number
          company_id?: string
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          idempotency_key?: string
          job_type?: string
          locked_at?: string | null
          locked_by?: string | null
          max_attempts?: number
          next_retry_at?: string | null
          payload?: NonNullable<Json>
          status?: string
          timeout_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_autonomous_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_daily_availability_snapshots: {
        Row: {
          available_qty: number
          company_id: string
          created_at: string
          damaged_qty: number
          id: string
          physical_qty: number
          product_id: string
          reserved_qty: number
          snapshot_date: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          available_qty?: number
          company_id: string
          created_at?: string
          damaged_qty?: number
          id?: string
          physical_qty?: number
          product_id: string
          reserved_qty?: number
          snapshot_date?: string
          warehouse_id: string
        }
        Update: {
          available_qty?: number
          company_id?: string
          created_at?: string
          damaged_qty?: number
          id?: string
          physical_qty?: number
          product_id?: string
          reserved_qty?: number
          snapshot_date?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_daily_availability_snapshots_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_daily_availability_snapshots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_daily_availability_snapshots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_daily_availability_snapshots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inv_daily_availability_snapshots_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inv_daily_availability_snapshots_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_decision_audit_trail: {
        Row: {
          actor_id: string | null
          company_id: string
          created_at: string
          from_state: string
          id: string
          metadata: NonNullable<Json>
          reason: string | null
          recommendation_id: string
          to_state: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          company_id: string
          created_at?: string
          from_state: string
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          recommendation_id: string
          to_state: string
        }
        Update: {
          actor_id?: string | null
          company_id?: string
          created_at?: string
          from_state?: string
          id?: string
          metadata?: NonNullable<Json>
          reason?: string | null
          recommendation_id?: string
          to_state?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_decision_audit_trail_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_decision_audit_trail_recommendation_id_fkey"
            columns: ["recommendation_id"]
            isOneToOne: false
            referencedRelation: "inv_intelligence_recommendations"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_demand_forecasts: {
        Row: {
          branch_id: string | null
          company_id: string
          confidence_score: number
          created_at: string
          daily_rate: number
          demand_pattern: string
          forecast_bias: number | null
          horizon_days: number
          id: string
          mae: number | null
          model_version: string
          predicted_qty: number
          product_id: string
          run_id: string | null
          selected_model: string
          stockout_adjusted: boolean
          wape: number | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          confidence_score?: number
          created_at?: string
          daily_rate?: number
          demand_pattern: string
          forecast_bias?: number | null
          horizon_days: number
          id?: string
          mae?: number | null
          model_version?: string
          predicted_qty?: number
          product_id: string
          run_id?: string | null
          selected_model: string
          stockout_adjusted?: boolean
          wape?: number | null
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          confidence_score?: number
          created_at?: string
          daily_rate?: number
          demand_pattern?: string
          forecast_bias?: number | null
          horizon_days?: number
          id?: string
          mae?: number | null
          model_version?: string
          predicted_qty?: number
          product_id?: string
          run_id?: string | null
          selected_model?: string
          stockout_adjusted?: boolean
          wape?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_demand_forecasts_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_demand_forecasts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_demand_forecasts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_demand_forecasts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_demand_forecasts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inv_demand_forecasts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inv_demand_forecasts_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "inv_intelligence_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_intelligence_config: {
        Row: {
          analysis_schedule: string
          branch_strategies: NonNullable<Json>
          company_id: string
          created_at: string
          dead_stock_days_threshold: number
          default_horizon_days: number
          default_lead_time_days: number
          forecast_horizons: number[]
          growth_rate_threshold: number
          id: string
          min_order_qty_default: number
          preferred_model: string
          review_period_days: number
          safety_stock_service_level: number
          slow_moving_days_threshold: number
          spike_zscore_threshold: number
          target_coverage_days: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_schedule?: string
          branch_strategies?: NonNullable<Json>
          company_id: string
          created_at?: string
          dead_stock_days_threshold?: number
          default_horizon_days?: number
          default_lead_time_days?: number
          forecast_horizons?: number[]
          growth_rate_threshold?: number
          id?: string
          min_order_qty_default?: number
          preferred_model?: string
          review_period_days?: number
          safety_stock_service_level?: number
          slow_moving_days_threshold?: number
          spike_zscore_threshold?: number
          target_coverage_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          analysis_schedule?: string
          branch_strategies?: NonNullable<Json>
          company_id?: string
          created_at?: string
          dead_stock_days_threshold?: number
          default_horizon_days?: number
          default_lead_time_days?: number
          forecast_horizons?: number[]
          growth_rate_threshold?: number
          id?: string
          min_order_qty_default?: number
          preferred_model?: string
          review_period_days?: number
          safety_stock_service_level?: number
          slow_moving_days_threshold?: number
          spike_zscore_threshold?: number
          target_coverage_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_intelligence_config_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_intelligence_recommendations: {
        Row: {
          agent_id: string | null
          approved_qty: number | null
          calculation_breakdown: NonNullable<Json>
          company_id: string
          confidence_score: number
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          expected_financial_impact: number
          from_branch_id: string | null
          id: string
          idempotency_key: string | null
          last_error: string | null
          lifecycle_state: string
          linked_po_id: string | null
          linked_transfer_id: string | null
          model_version: string
          outcome_notes: string | null
          outcome_verified_at: string | null
          product_id: string
          reason: string
          rec_type: string
          recommended_qty: number
          retry_count: number
          risk_level: string
          run_id: string | null
          source_snapshot: NonNullable<Json>
          status: string
          supplier_id: string | null
          to_branch_id: string | null
          updated_at: string
          urgency: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          approved_qty?: number | null
          calculation_breakdown?: NonNullable<Json>
          company_id: string
          confidence_score?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          expected_financial_impact?: number
          from_branch_id?: string | null
          id?: string
          idempotency_key?: string | null
          last_error?: string | null
          lifecycle_state?: string
          linked_po_id?: string | null
          linked_transfer_id?: string | null
          model_version?: string
          outcome_notes?: string | null
          outcome_verified_at?: string | null
          product_id: string
          reason: string
          rec_type: string
          recommended_qty?: number
          retry_count?: number
          risk_level?: string
          run_id?: string | null
          source_snapshot?: NonNullable<Json>
          status?: string
          supplier_id?: string | null
          to_branch_id?: string | null
          updated_at?: string
          urgency?: string
        }
        Update: {
          agent_id?: string | null
          approved_qty?: number | null
          calculation_breakdown?: NonNullable<Json>
          company_id?: string
          confidence_score?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          expected_financial_impact?: number
          from_branch_id?: string | null
          id?: string
          idempotency_key?: string | null
          last_error?: string | null
          lifecycle_state?: string
          linked_po_id?: string | null
          linked_transfer_id?: string | null
          model_version?: string
          outcome_notes?: string | null
          outcome_verified_at?: string | null
          product_id?: string
          reason?: string
          rec_type?: string
          recommended_qty?: number
          retry_count?: number
          risk_level?: string
          run_id?: string | null
          source_snapshot?: NonNullable<Json>
          status?: string
          supplier_id?: string | null
          to_branch_id?: string | null
          updated_at?: string
          urgency?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_intel_recs_linked_po_fk"
            columns: ["linked_po_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_orders"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_from_branch_id_fkey"
            columns: ["from_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_linked_transfer_id_fkey"
            columns: ["linked_transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "inv_intelligence_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
          {
            foreignKeyName: "inv_intelligence_recommendations_to_branch_id_fkey"
            columns: ["to_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_intelligence_runs: {
        Row: {
          champion_model: string | null
          company_id: string
          completed_at: string | null
          forecasts_generated: number
          id: string
          products_analyzed: number
          purchase_recommendations_count: number
          started_at: string
          status: string
          summary: NonNullable<Json>
          transfer_recommendations_count: number
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          champion_model?: string | null
          company_id: string
          completed_at?: string | null
          forecasts_generated?: number
          id?: string
          products_analyzed?: number
          purchase_recommendations_count?: number
          started_at?: string
          status?: string
          summary?: NonNullable<Json>
          transfer_recommendations_count?: number
          triggered_by?: string | null
        }
        Update: {
          champion_model?: string | null
          company_id?: string
          completed_at?: string | null
          forecasts_generated?: number
          id?: string
          products_analyzed?: number
          purchase_recommendations_count?: number
          started_at?: string
          status?: string
          summary?: NonNullable<Json>
          transfer_recommendations_count?: number
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inv_intelligence_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_model_evaluations: {
        Row: {
          branch_id: string | null
          company_id: string
          demand_pattern: string
          evaluated_at: string
          forecast_bias: number
          id: string
          is_champion: boolean
          mae: number
          model_name: string
          model_version: string
          run_id: string | null
          sample_count: number
          wape: number
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          demand_pattern?: string
          evaluated_at?: string
          forecast_bias?: number
          id?: string
          is_champion?: boolean
          mae?: number
          model_name: string
          model_version?: string
          run_id?: string | null
          sample_count?: number
          wape?: number
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          demand_pattern?: string
          evaluated_at?: string
          forecast_bias?: number
          id?: string
          is_champion?: boolean
          mae?: number
          model_name?: string
          model_version?: string
          run_id?: string | null
          sample_count?: number
          wape?: number
        }
        Relationships: [
          {
            foreignKeyName: "inv_model_evaluations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_model_evaluations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_model_evaluations_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "inv_intelligence_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_scheduled_jobs_log: {
        Row: {
          attempt_count: number
          company_id: string | null
          completed_at: string | null
          error_message: string | null
          id: string
          job_name: string
          snapshots_captured: number
          stale_recommendations_marked: number
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          company_id?: string | null
          completed_at?: string | null
          error_message?: string | null
          id?: string
          job_name: string
          snapshots_captured?: number
          stale_recommendations_marked?: number
          started_at?: string
          status: string
        }
        Update: {
          attempt_count?: number
          company_id?: string | null
          completed_at?: string | null
          error_message?: string | null
          id?: string
          job_name?: string
          snapshots_captured?: number
          stale_recommendations_marked?: number
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_scheduled_jobs_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_stock_audits: {
        Row: {
          audit_number: string
          company_id: string
          completed_at: string | null
          created_at: string | null
          created_by: string | null
          id: string
          notes: string | null
          scheduled_date: string | null
          status: Database["public"]["Enums"]["inv_audit_status"] | null
          title: string
          updated_at: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          audit_number: string
          company_id: string
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          notes?: string | null
          scheduled_date?: string | null
          status?: Database["public"]["Enums"]["inv_audit_status"] | null
          title: string
          updated_at?: string | null
          warehouse_id: string
        }
        Update: {
          audit_number?: string
          company_id?: string
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          notes?: string | null
          scheduled_date?: string | null
          status?: Database["public"]["Enums"]["inv_audit_status"] | null
          title?: string
          updated_at?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_stock_audits_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "inv_warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_stock_ledger: {
        Row: {
          average_cost: number | null
          company_id: string
          created_at: string | null
          id: string
          last_movement_at: string | null
          product_id: string
          quantity: number | null
          updated_at: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          average_cost?: number | null
          company_id: string
          created_at?: string | null
          id?: string
          last_movement_at?: string | null
          product_id: string
          quantity?: number | null
          updated_at?: string | null
          warehouse_id: string
        }
        Update: {
          average_cost?: number | null
          company_id?: string
          created_at?: string | null
          id?: string
          last_movement_at?: string | null
          product_id?: string
          quantity?: number | null
          updated_at?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_stock_ledger_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_stock_ledger_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_stock_ledger_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inv_stock_ledger_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "inv_stock_ledger_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "inv_warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_stock_movements: {
        Row: {
          company_id: string
          created_at: string | null
          created_by: string | null
          id: string
          movement_date: string
          movement_number: string
          movement_type: Database["public"]["Enums"]["inv_movement_type"]
          notes: string | null
          reference_id: string | null
          reference_type: string | null
          status: Database["public"]["Enums"]["inv_movement_status"] | null
          to_warehouse_id: string | null
          updated_at: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          movement_date?: string
          movement_number: string
          movement_type: Database["public"]["Enums"]["inv_movement_type"]
          notes?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: Database["public"]["Enums"]["inv_movement_status"] | null
          to_warehouse_id?: string | null
          updated_at?: string | null
          warehouse_id: string
        }
        Update: {
          company_id?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          movement_date?: string
          movement_number?: string
          movement_type?: Database["public"]["Enums"]["inv_movement_type"]
          notes?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: Database["public"]["Enums"]["inv_movement_status"] | null
          to_warehouse_id?: string | null
          updated_at?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inv_stock_movements_to_warehouse_id_fkey"
            columns: ["to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "inv_warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inv_stock_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "inv_warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inv_warehouses: {
        Row: {
          branch_id: string | null
          code: string
          company_id: string
          created_at: string | null
          deleted_at: string | null
          id: string
          is_active: boolean | null
          is_primary: boolean | null
          location: string | null
          name_ar: string
          name_en: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          code: string
          company_id: string
          created_at?: string | null
          deleted_at?: string | null
          id?: string
          is_active?: boolean | null
          is_primary?: boolean | null
          location?: string | null
          name_ar: string
          name_en?: string | null
          updated_at?: string | null
        }
        Update: {
          branch_id?: string | null
          code?: string
          company_id?: string
          created_at?: string | null
          deleted_at?: string | null
          id?: string
          is_active?: boolean | null
          is_primary?: boolean | null
          location?: string | null
          name_ar?: string
          name_en?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      inventory_session_drafts: {
        Row: {
          created_at: string | null
          id: string
          items: NonNullable<Json>
          session_id: string
          updated_at: string | null
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          items?: NonNullable<Json>
          session_id: string
          updated_at?: string | null
          warehouse_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          items?: NonNullable<Json>
          session_id?: string
          updated_at?: string | null
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_session_drafts_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "audit_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_session_drafts_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_transactions: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          product_id: string
          quantity: number
          reference_id: string | null
          reference_type: string | null
          total_cost: number
          transaction_type: string
          unit_cost: number
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          product_id: string
          quantity: number
          reference_id?: string | null
          reference_type?: string | null
          total_cost: number
          transaction_type: string
          unit_cost: number
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          product_id?: string
          quantity?: number
          reference_id?: string | null
          reference_type?: string | null
          total_cost?: number
          transaction_type?: string
          unit_cost?: number
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_it_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_it_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_it_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["company_id", "product_id"]
          },
          {
            foreignKeyName: "fk_it_company_warehouse"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "inventory_transactions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          email: string
          expires_at: string
          id: string
          role: string
          status: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          email: string
          expires_at?: string
          id?: string
          role?: string
          status?: string
          token?: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          email?: string
          expires_at?: string
          id?: string
          role?: string
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_branch_same_company_fkey"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "invitations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          company_id: string
          cost_price: number
          created_at: string
          description: string | null
          discount_amount: number
          id: string
          invoice_id: string
          is_core_return: boolean | null
          product_id: string | null
          quantity: number
          source_branch_id: string | null
          source_warehouse_id: string | null
          tax_amount: number
          tax_rate_id: string | null
          total: number
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          cost_price?: number
          created_at?: string
          description?: string | null
          discount_amount?: number
          id?: string
          invoice_id: string
          is_core_return?: boolean | null
          product_id?: string | null
          quantity?: number
          source_branch_id?: string | null
          source_warehouse_id?: string | null
          tax_amount?: number
          tax_rate_id?: string | null
          total?: number
          unit_price?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          cost_price?: number
          created_at?: string
          description?: string | null
          discount_amount?: number
          id?: string
          invoice_id?: string
          is_core_return?: boolean | null
          product_id?: string | null
          quantity?: number
          source_branch_id?: string | null
          source_warehouse_id?: string | null
          tax_amount?: number
          tax_rate_id?: string | null
          total?: number
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_invoice_items_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_invoice_items_company_invoice"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoice_items_company_invoice"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoice_items_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoice_items_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoice_items_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["company_id", "product_id"]
          },
          {
            foreignKeyName: "fk_invoice_items_company_tax_rate"
            columns: ["company_id", "tax_rate_id"]
            isOneToOne: false
            referencedRelation: "tax_rates"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "invoice_items_source_branch_id_fkey"
            columns: ["source_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_source_warehouse_id_fkey"
            columns: ["source_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          advance_payment: number
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          deleted_at: string | null
          discount_amount: number
          due_date: string | null
          exchange_rate: number
          fiscal_year_id: string | null
          id: string
          idempotency_key: string | null
          invoice_number: string | null
          issue_date: string
          notes: string | null
          offline_reference: string | null
          paid_amount: number
          party_id: string | null
          payment_account_id: string | null
          payment_method: string | null
          reference_invoice_id: string | null
          return_reason: string | null
          return_status: string
          returned_amount: number
          status: string
          subtotal: number
          subtotal_document_amount: number | null
          tax_amount: number
          total_amount: number
          total_document_amount: number | null
          type: string
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          advance_payment?: number
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deleted_at?: string | null
          discount_amount?: number
          due_date?: string | null
          exchange_rate?: number
          fiscal_year_id?: string | null
          id?: string
          idempotency_key?: string | null
          invoice_number?: string | null
          issue_date?: string
          notes?: string | null
          offline_reference?: string | null
          paid_amount?: number
          party_id?: string | null
          payment_account_id?: string | null
          payment_method?: string | null
          reference_invoice_id?: string | null
          return_reason?: string | null
          return_status?: string
          returned_amount?: number
          status?: string
          subtotal?: number
          subtotal_document_amount?: number | null
          tax_amount?: number
          total_amount?: number
          total_document_amount?: number | null
          type: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          advance_payment?: number
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deleted_at?: string | null
          discount_amount?: number
          due_date?: string | null
          exchange_rate?: number
          fiscal_year_id?: string | null
          id?: string
          idempotency_key?: string | null
          invoice_number?: string | null
          issue_date?: string
          notes?: string | null
          offline_reference?: string | null
          paid_amount?: number
          party_id?: string | null
          payment_account_id?: string | null
          payment_method?: string | null
          reference_invoice_id?: string | null
          return_reason?: string | null
          return_status?: string
          returned_amount?: number
          status?: string
          subtotal?: number
          subtotal_document_amount?: number | null
          tax_amount?: number
          total_amount?: number
          total_document_amount?: number | null
          type?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_invoices_company_account"
            columns: ["company_id", "payment_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoices_company_account"
            columns: ["company_id", "payment_account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoices_company_reference"
            columns: ["company_id", "reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoices_company_reference"
            columns: ["company_id", "reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoices_fiscal_year"
            columns: ["fiscal_year_id"]
            isOneToOne: false
            referencedRelation: "fiscal_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "invoices_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
          {
            foreignKeyName: "invoices_payment_account_id_fkey"
            columns: ["payment_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_payment_account_id_fkey"
            columns: ["payment_account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_reference_invoice_id_fkey"
            columns: ["reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_reference_invoice_id_fkey"
            columns: ["reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_reference_invoice_id_fkey"
            columns: ["reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "v_invoice_currency_audit"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          entry_date: string
          entry_number: number
          fiscal_year_id: string | null
          id: string
          reference_id: string | null
          reference_type: string | null
          reversed_by_je_id: string | null
          status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          entry_date?: string
          entry_number: number
          fiscal_year_id?: string | null
          id?: string
          reference_id?: string | null
          reference_type?: string | null
          reversed_by_je_id?: string | null
          status?: string
          updated_at?: string | null
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          entry_date?: string
          entry_number?: number
          fiscal_year_id?: string | null
          id?: string
          reference_id?: string | null
          reference_type?: string | null
          reversed_by_je_id?: string | null
          status?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_journal_entries_company_branch"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "journal_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_created_by_profile_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_created_by_profile_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_fiscal_year_id_fkey"
            columns: ["fiscal_year_id"]
            isOneToOne: false
            referencedRelation: "fiscal_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reversed_by_je_id_fkey"
            columns: ["reversed_by_je_id"]
            isOneToOne: false
            referencedRelation: "active_journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_reversed_by_je_id_fkey"
            columns: ["reversed_by_je_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entry_lines: {
        Row: {
          account_id: string
          branch_id: string | null
          company_id: string
          created_at: string
          credit_amount: number
          currency_code: string | null
          debit_amount: number
          deleted_at: string | null
          description: string | null
          exchange_rate: number | null
          foreign_amount: number | null
          id: string
          journal_entry_id: string
          party_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          branch_id?: string | null
          company_id: string
          created_at?: string
          credit_amount?: number
          currency_code?: string | null
          debit_amount?: number
          deleted_at?: string | null
          description?: string | null
          exchange_rate?: number | null
          foreign_amount?: number | null
          id?: string
          journal_entry_id: string
          party_id?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          branch_id?: string | null
          company_id?: string
          created_at?: string
          credit_amount?: number
          currency_code?: string | null
          debit_amount?: number
          deleted_at?: string | null
          description?: string | null
          exchange_rate?: number | null
          foreign_amount?: number | null
          id?: string
          journal_entry_id?: string
          party_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_jel_company_branch"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_jel_company_je"
            columns: ["company_id", "journal_entry_id"]
            isOneToOne: false
            referencedRelation: "active_journal_entries"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_jel_company_je"
            columns: ["company_id", "journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_jel_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_jel_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_jel_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["company_id", "party_id"]
          },
          {
            foreignKeyName: "fk_journal_entry_lines_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entry_lines_account_id_fkey"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "journal_entry_lines_account_id_fkey"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      jwt_signing_secrets: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      messaging_config: {
        Row: {
          company_id: string
          created_at: string
          has_sms_key: boolean | null
          has_telegram_token: boolean | null
          has_whatsapp_key: boolean | null
          id: string
          notify_on_expense: boolean
          notify_on_low_stock: boolean
          notify_on_payment_bond: boolean
          notify_on_purchase: boolean
          notify_on_sale: boolean
          notify_on_stock_transfer: boolean
          sms_api_key: string | null
          sms_api_url: string | null
          sms_enabled: boolean
          sms_sender_id: string | null
          telegram_bot_token: string
          telegram_chat_id: string
          telegram_enabled: boolean
          updated_at: string
          whatsapp_api_key: string
          whatsapp_api_url: string
          whatsapp_enabled: boolean
          whatsapp_phone: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          has_sms_key?: boolean | null
          has_telegram_token?: boolean | null
          has_whatsapp_key?: boolean | null
          id?: string
          notify_on_expense?: boolean
          notify_on_low_stock?: boolean
          notify_on_payment_bond?: boolean
          notify_on_purchase?: boolean
          notify_on_sale?: boolean
          notify_on_stock_transfer?: boolean
          sms_api_key?: string | null
          sms_api_url?: string | null
          sms_enabled?: boolean
          sms_sender_id?: string | null
          telegram_bot_token?: string
          telegram_chat_id?: string
          telegram_enabled?: boolean
          updated_at?: string
          whatsapp_api_key?: string
          whatsapp_api_url?: string
          whatsapp_enabled?: boolean
          whatsapp_phone?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          has_sms_key?: boolean | null
          has_telegram_token?: boolean | null
          has_whatsapp_key?: boolean | null
          id?: string
          notify_on_expense?: boolean
          notify_on_low_stock?: boolean
          notify_on_payment_bond?: boolean
          notify_on_purchase?: boolean
          notify_on_sale?: boolean
          notify_on_stock_transfer?: boolean
          sms_api_key?: string | null
          sms_api_url?: string | null
          sms_enabled?: boolean
          sms_sender_id?: string | null
          telegram_bot_token?: string
          telegram_chat_id?: string
          telegram_enabled?: boolean
          updated_at?: string
          whatsapp_api_key?: string
          whatsapp_api_url?: string
          whatsapp_enabled?: boolean
          whatsapp_phone?: string
        }
        Relationships: [
          {
            foreignKeyName: "messaging_config_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_targets: {
        Row: {
          branch_id: string | null
          collection_target: number
          company_id: string
          created_at: string
          id: string
          month: number
          sales_target: number
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          collection_target?: number
          company_id: string
          created_at?: string
          id?: string
          month: number
          sales_target?: number
          updated_at?: string
          year: number
        }
        Update: {
          branch_id?: string | null
          collection_target?: number
          company_id?: string
          created_at?: string
          id?: string
          month?: number
          sales_target?: number
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "monthly_targets_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monthly_targets_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_log: {
        Row: {
          channel: string
          company_id: string
          created_at: string
          error_message: string | null
          event_type: string
          id: string
          message: string
          reference_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          company_id: string
          created_at?: string
          error_message?: string | null
          event_type: string
          id?: string
          message: string
          reference_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          channel?: string
          company_id?: string
          created_at?: string
          error_message?: string | null
          event_type?: string
          id?: string
          message?: string
          reference_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_log_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      part_catalog_cache: {
        Row: {
          cached_at: string | null
          company_id: string | null
          description: string | null
          display_number: string | null
          expires_at: string | null
          id: string
          manufacturer: string | null
          manufacturer_id: number | null
          normalized_number: string
          provider: string
          response_json: Json | null
        }
        ComputedFields: never
        Insert: {
          cached_at?: string | null
          company_id?: string | null
          description?: string | null
          display_number?: string | null
          expires_at?: string | null
          id?: string
          manufacturer?: string | null
          manufacturer_id?: number | null
          normalized_number: string
          provider: string
          response_json?: Json | null
        }
        Update: {
          cached_at?: string | null
          company_id?: string | null
          description?: string | null
          display_number?: string | null
          expires_at?: string | null
          id?: string
          manufacturer?: string | null
          manufacturer_id?: number | null
          normalized_number?: string
          provider?: string
          response_json?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "part_catalog_cache_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      part_compatibility: {
        Row: {
          company_id: string
          compatibility_status: string
          confidence: number | null
          created_at: string | null
          engine_code: string | null
          evidence: Json | null
          id: string
          manufacturer: string | null
          part_number: string
          source: string
          updated_at: string | null
          vehicle_make: string
          vehicle_model: string | null
          vehicle_year_from: number | null
          vehicle_year_to: number | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          compatibility_status?: string
          confidence?: number | null
          created_at?: string | null
          engine_code?: string | null
          evidence?: Json | null
          id?: string
          manufacturer?: string | null
          part_number: string
          source?: string
          updated_at?: string | null
          vehicle_make: string
          vehicle_model?: string | null
          vehicle_year_from?: number | null
          vehicle_year_to?: number | null
        }
        Update: {
          company_id?: string
          compatibility_status?: string
          confidence?: number | null
          created_at?: string | null
          engine_code?: string | null
          evidence?: Json | null
          id?: string
          manufacturer?: string | null
          part_number?: string
          source?: string
          updated_at?: string | null
          vehicle_make?: string
          vehicle_model?: string | null
          vehicle_year_from?: number | null
          vehicle_year_to?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "part_compatibility_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      parties: {
        Row: {
          address: string | null
          avg_rating: number | null
          birth_date: string | null
          branch_id: string | null
          category_id: string | null
          commercial_registration: string | null
          company_id: string
          created_at: string
          credit_limit: number | null
          customer_since: string | null
          customer_type: string | null
          deleted_at: string | null
          delivery_lead_days: number | null
          email: string | null
          id: string
          is_active_supplier: boolean | null
          is_collectible: boolean
          last_contact_date: string | null
          last_invoice_date: string | null
          last_purchase_date: string | null
          lead_source: string | null
          loyalty_points: number | null
          min_order_amount: number | null
          name: string
          party_category: string
          payment_terms_days: number | null
          phone: string | null
          phone_secondary: string | null
          portal_token: string | null
          preferred_contact_method: string | null
          satisfaction_score: number | null
          search_vector: unknown
          status: string
          supplier_type: string | null
          tax_number: string | null
          total_invoices_count: number | null
          total_orders_count: number | null
          total_paid_amount: number | null
          total_purchases_amount: number | null
          type: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          avg_rating?: number | null
          birth_date?: string | null
          branch_id?: string | null
          category_id?: string | null
          commercial_registration?: string | null
          company_id: string
          created_at?: string
          credit_limit?: number | null
          customer_since?: string | null
          customer_type?: string | null
          deleted_at?: string | null
          delivery_lead_days?: number | null
          email?: string | null
          id?: string
          is_active_supplier?: boolean | null
          is_collectible?: boolean
          last_contact_date?: string | null
          last_invoice_date?: string | null
          last_purchase_date?: string | null
          lead_source?: string | null
          loyalty_points?: number | null
          min_order_amount?: number | null
          name: string
          party_category?: string
          payment_terms_days?: number | null
          phone?: string | null
          phone_secondary?: string | null
          portal_token?: string | null
          preferred_contact_method?: string | null
          satisfaction_score?: number | null
          search_vector?: unknown
          status?: string
          supplier_type?: string | null
          tax_number?: string | null
          total_invoices_count?: number | null
          total_orders_count?: number | null
          total_paid_amount?: number | null
          total_purchases_amount?: number | null
          type: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          avg_rating?: number | null
          birth_date?: string | null
          branch_id?: string | null
          category_id?: string | null
          commercial_registration?: string | null
          company_id?: string
          created_at?: string
          credit_limit?: number | null
          customer_since?: string | null
          customer_type?: string | null
          deleted_at?: string | null
          delivery_lead_days?: number | null
          email?: string | null
          id?: string
          is_active_supplier?: boolean | null
          is_collectible?: boolean
          last_contact_date?: string | null
          last_invoice_date?: string | null
          last_purchase_date?: string | null
          lead_source?: string | null
          loyalty_points?: number | null
          min_order_amount?: number | null
          name?: string
          party_category?: string
          payment_terms_days?: number | null
          phone?: string | null
          phone_secondary?: string | null
          portal_token?: string | null
          preferred_contact_method?: string | null
          satisfaction_score?: number | null
          search_vector?: unknown
          status?: string
          supplier_type?: string | null
          tax_number?: string | null
          total_invoices_count?: number | null
          total_orders_count?: number | null
          total_paid_amount?: number | null
          total_purchases_amount?: number | null
          type?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_parties_company_branch"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "parties_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parties_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "party_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parties_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      party_categories: {
        Row: {
          company_id: string
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          type: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "party_categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      party_opening_balances: {
        Row: {
          amount: number
          branch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          currency_code: string
          direction: string
          entry_date: string
          id: string
          notes: string | null
          party_id: string
          reference_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          direction?: string
          entry_date?: string
          id?: string
          notes?: string | null
          party_id: string
          reference_number?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          branch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency_code?: string
          direction?: string
          entry_date?: string
          id?: string
          notes?: string | null
          party_id?: string
          reference_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "party_opening_balances_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_opening_balances_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_opening_balances_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_opening_balances_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "party_opening_balances_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      payment_allocations: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          deleted_at: string | null
          id: string
          invoice_id: string
          payment_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          company_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          invoice_id: string
          payment_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          invoice_id?: string
          payment_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_pa_company_invoice"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_pa_company_invoice"
            columns: ["company_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_pa_company_payment"
            columns: ["company_id", "payment_id"]
            isOneToOne: false
            referencedRelation: "active_payments"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_pa_company_payment"
            columns: ["company_id", "payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "payment_allocations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          account_id: string | null
          amount: number
          branch_id: string | null
          company_id: string
          counterparty_account_id: string | null
          created_at: string
          created_by: string | null
          currency_code: string
          deleted_at: string | null
          exchange_rate: number
          id: string
          idempotency_key: string | null
          notes: string | null
          offline_reference: string | null
          party_id: string | null
          payment_date: string
          payment_method: string
          payment_number: string | null
          reference_id: string | null
          reference_type: string | null
          settlement_amount: number | null
          settlement_currency_code: string | null
          settlement_exchange_rate: number | null
          status: string
          type: string
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          branch_id?: string | null
          company_id: string
          counterparty_account_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deleted_at?: string | null
          exchange_rate?: number
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          offline_reference?: string | null
          party_id?: string | null
          payment_date?: string
          payment_method?: string
          payment_number?: string | null
          reference_id?: string | null
          reference_type?: string | null
          settlement_amount?: number | null
          settlement_currency_code?: string | null
          settlement_exchange_rate?: number | null
          status?: string
          type: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string | null
          amount?: number
          branch_id?: string | null
          company_id?: string
          counterparty_account_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_code?: string
          deleted_at?: string | null
          exchange_rate?: number
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          offline_reference?: string | null
          party_id?: string | null
          payment_date?: string
          payment_method?: string
          payment_number?: string | null
          reference_id?: string | null
          reference_type?: string | null
          settlement_amount?: number | null
          settlement_currency_code?: string | null
          settlement_exchange_rate?: number | null
          status?: string
          type?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_payments_company_account"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_account"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_branch"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["company_id", "party_id"]
          },
          {
            foreignKeyName: "payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_counterparty_account_id_fkey"
            columns: ["counterparty_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_counterparty_account_id_fkey"
            columns: ["counterparty_account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "payments_settlement_currency_code_fkey"
            columns: ["settlement_currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      pg_credential_dump: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      phase3_cleanup_backups: {
        Row: {
          batch_tag: string
          created_at: string
          entity_id: string
          entity_table: string
          id: string
          item_code: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          batch_tag: string
          created_at?: string
          entity_id: string
          entity_table: string
          id?: string
          item_code: string
          snapshot: NonNullable<Json>
        }
        Update: {
          batch_tag?: string
          created_at?: string
          entity_id?: string
          entity_table?: string
          id?: string
          item_code?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      prc_contract_items: {
        Row: {
          agreed_price: number
          company_id: string
          contract_id: string
          contract_item_id: string
          created_at: string
          currency: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          agreed_price: number
          company_id: string
          contract_id: string
          contract_item_id?: string
          created_at?: string
          currency?: string
          product_id: string
        }
        Update: {
          agreed_price?: number
          company_id?: string
          contract_id?: string
          contract_item_id?: string
          created_at?: string
          currency?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_contract_items_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "prc_supplier_contracts"
            referencedColumns: ["contract_id"]
          },
        ]
      }
      prc_goods_receipt_documents: {
        Row: {
          company_id: string
          created_at: string
          document_id: string
          document_type: string
          file_url: string
          grn_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          document_id?: string
          document_type: string
          file_url: string
          grn_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          document_id?: string
          document_type?: string
          file_url?: string
          grn_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_goods_receipt_documents_grn_id_fkey"
            columns: ["grn_id"]
            isOneToOne: false
            referencedRelation: "prc_goods_receipts"
            referencedColumns: ["grn_id"]
          },
        ]
      }
      prc_goods_receipt_items: {
        Row: {
          accepted_quantity: number
          company_id: string
          created_at: string
          delivered_quantity: number
          grn_id: string
          grn_item_id: string
          po_item_id: string
          product_id: string | null
          rejected_quantity: number
          rejection_reason: string | null
          unit_of_measure: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_quantity?: number
          company_id: string
          created_at?: string
          delivered_quantity?: number
          grn_id: string
          grn_item_id?: string
          po_item_id: string
          product_id?: string | null
          rejected_quantity?: number
          rejection_reason?: string | null
          unit_of_measure: string
          updated_at?: string
        }
        Update: {
          accepted_quantity?: number
          company_id?: string
          created_at?: string
          delivered_quantity?: number
          grn_id?: string
          grn_item_id?: string
          po_item_id?: string
          product_id?: string | null
          rejected_quantity?: number
          rejection_reason?: string | null
          unit_of_measure?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_goods_receipt_items_grn_id_fkey"
            columns: ["grn_id"]
            isOneToOne: false
            referencedRelation: "prc_goods_receipts"
            referencedColumns: ["grn_id"]
          },
          {
            foreignKeyName: "prc_goods_receipt_items_po_item_id_fkey"
            columns: ["po_item_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_order_items"
            referencedColumns: ["po_item_id"]
          },
        ]
      }
      prc_goods_receipts: {
        Row: {
          company_id: string
          created_at: string
          delivery_note_number: string | null
          grn_id: string
          grn_number: string
          notes: string | null
          po_id: string
          receipt_date: string
          received_by: string
          status: string
          supplier_id: string
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          delivery_note_number?: string | null
          grn_id?: string
          grn_number: string
          notes?: string | null
          po_id: string
          receipt_date?: string
          received_by: string
          status?: string
          supplier_id: string
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          delivery_note_number?: string | null
          grn_id?: string
          grn_number?: string
          notes?: string | null
          po_id?: string
          receipt_date?: string
          received_by?: string
          status?: string
          supplier_id?: string
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_prc_grn_company_warehouse"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "prc_goods_receipts_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_orders"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "prc_goods_receipts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_purchase_invoice_items: {
        Row: {
          company_id: string
          created_at: string
          description: string
          grn_item_id: string | null
          invoice_id: string
          invoice_item_id: string
          invoiced_quantity: number
          po_item_id: string | null
          product_id: string | null
          tax_amount: number | null
          total_price: number
          unit_price: number
          updated_at: string
          variance_amount: number | null
          variance_reason: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          description: string
          grn_item_id?: string | null
          invoice_id: string
          invoice_item_id?: string
          invoiced_quantity: number
          po_item_id?: string | null
          product_id?: string | null
          tax_amount?: number | null
          total_price: number
          unit_price: number
          updated_at?: string
          variance_amount?: number | null
          variance_reason?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          description?: string
          grn_item_id?: string | null
          invoice_id?: string
          invoice_item_id?: string
          invoiced_quantity?: number
          po_item_id?: string | null
          product_id?: string | null
          tax_amount?: number | null
          total_price?: number
          unit_price?: number
          updated_at?: string
          variance_amount?: number | null
          variance_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_purchase_invoice_items_grn_item_id_fkey"
            columns: ["grn_item_id"]
            isOneToOne: false
            referencedRelation: "prc_goods_receipt_items"
            referencedColumns: ["grn_item_id"]
          },
          {
            foreignKeyName: "prc_purchase_invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_invoices"
            referencedColumns: ["invoice_id"]
          },
          {
            foreignKeyName: "prc_purchase_invoice_items_po_item_id_fkey"
            columns: ["po_item_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_order_items"
            referencedColumns: ["po_item_id"]
          },
        ]
      }
      prc_purchase_invoices: {
        Row: {
          company_id: string
          created_at: string
          currency: string
          due_date: string | null
          invoice_date: string
          invoice_id: string
          invoice_number: string
          matching_status: string
          po_id: string
          status: string
          subtotal: number | null
          supplier_id: string
          tax_amount: number | null
          total_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          currency?: string
          due_date?: string | null
          invoice_date: string
          invoice_id?: string
          invoice_number: string
          matching_status?: string
          po_id: string
          status?: string
          subtotal?: number | null
          supplier_id: string
          tax_amount?: number | null
          total_amount?: number | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          currency?: string
          due_date?: string | null
          invoice_date?: string
          invoice_id?: string
          invoice_number?: string
          matching_status?: string
          po_id?: string
          status?: string
          subtotal?: number | null
          supplier_id?: string
          tax_amount?: number | null
          total_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_purchase_invoices_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_orders"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "prc_purchase_invoices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_purchase_order_documents: {
        Row: {
          company_id: string
          created_at: string
          document_id: string
          document_type: string
          file_url: string
          po_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          document_id?: string
          document_type: string
          file_url: string
          po_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          document_id?: string
          document_type?: string
          file_url?: string
          po_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_purchase_order_documents_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_orders"
            referencedColumns: ["po_id"]
          },
        ]
      }
      prc_purchase_order_items: {
        Row: {
          company_id: string
          created_at: string
          description: string
          discount_percentage: number | null
          net_unit_price: number
          po_id: string
          po_item_id: string
          pr_item_id: string | null
          product_id: string | null
          quantity: number
          received_quantity: number | null
          tax_percentage: number | null
          total_price: number
          unit_of_measure: string
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          description: string
          discount_percentage?: number | null
          net_unit_price: number
          po_id: string
          po_item_id?: string
          pr_item_id?: string | null
          product_id?: string | null
          quantity: number
          received_quantity?: number | null
          tax_percentage?: number | null
          total_price: number
          unit_of_measure: string
          unit_price: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          description?: string
          discount_percentage?: number | null
          net_unit_price?: number
          po_id?: string
          po_item_id?: string
          pr_item_id?: string | null
          product_id?: string | null
          quantity?: number
          received_quantity?: number | null
          tax_percentage?: number | null
          total_price?: number
          unit_of_measure?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_purchase_order_items_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_orders"
            referencedColumns: ["po_id"]
          },
          {
            foreignKeyName: "prc_purchase_order_items_pr_item_id_fkey"
            columns: ["pr_item_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_request_items"
            referencedColumns: ["pr_item_id"]
          },
        ]
      }
      prc_purchase_orders: {
        Row: {
          buyer_id: string
          company_id: string
          contract_id: string | null
          created_at: string
          currency: string
          expected_delivery_date: string | null
          idempotency_key: string | null
          idempotency_payload_hash: string | null
          issue_date: string | null
          notes: string | null
          payment_terms: string | null
          po_id: string
          po_number: string
          quotation_id: string | null
          rfq_id: string | null
          shipping_address_id: string | null
          shipping_terms: string | null
          status: string
          subtotal: number | null
          supplier_id: string
          tax_amount: number | null
          total_amount: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          company_id: string
          contract_id?: string | null
          created_at?: string
          currency?: string
          expected_delivery_date?: string | null
          idempotency_key?: string | null
          idempotency_payload_hash?: string | null
          issue_date?: string | null
          notes?: string | null
          payment_terms?: string | null
          po_id?: string
          po_number: string
          quotation_id?: string | null
          rfq_id?: string | null
          shipping_address_id?: string | null
          shipping_terms?: string | null
          status?: string
          subtotal?: number | null
          supplier_id: string
          tax_amount?: number | null
          total_amount?: number | null
          updated_at?: string
        }
        Update: {
          buyer_id?: string
          company_id?: string
          contract_id?: string | null
          created_at?: string
          currency?: string
          expected_delivery_date?: string | null
          idempotency_key?: string | null
          idempotency_payload_hash?: string | null
          issue_date?: string | null
          notes?: string | null
          payment_terms?: string | null
          po_id?: string
          po_number?: string
          quotation_id?: string | null
          rfq_id?: string | null
          shipping_address_id?: string | null
          shipping_terms?: string | null
          status?: string
          subtotal?: number | null
          supplier_id?: string
          tax_amount?: number | null
          total_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_purchase_orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prc_purchase_orders_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "prc_supplier_contracts"
            referencedColumns: ["contract_id"]
          },
          {
            foreignKeyName: "prc_purchase_orders_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "prc_quotations"
            referencedColumns: ["quotation_id"]
          },
          {
            foreignKeyName: "prc_purchase_orders_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "prc_rfqs"
            referencedColumns: ["rfq_id"]
          },
          {
            foreignKeyName: "prc_purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_purchase_request_documents: {
        Row: {
          company_id: string
          created_at: string
          document_id: string
          document_type: string
          file_url: string
          pr_id: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          document_id?: string
          document_type: string
          file_url: string
          pr_id: string
          uploaded_by: string
        }
        Update: {
          company_id?: string
          created_at?: string
          document_id?: string
          document_type?: string
          file_url?: string
          pr_id?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_purchase_request_documents_pr_id_fkey"
            columns: ["pr_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_requests"
            referencedColumns: ["pr_id"]
          },
        ]
      }
      prc_purchase_request_items: {
        Row: {
          company_id: string
          created_at: string
          description: string
          estimated_unit_price: number | null
          pr_id: string
          pr_item_id: string
          product_id: string | null
          quantity: number
          total_estimated_price: number | null
          unit_of_measure: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          description: string
          estimated_unit_price?: number | null
          pr_id: string
          pr_item_id?: string
          product_id?: string | null
          quantity?: number
          total_estimated_price?: number | null
          unit_of_measure: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          description?: string
          estimated_unit_price?: number | null
          pr_id?: string
          pr_item_id?: string
          product_id?: string | null
          quantity?: number
          total_estimated_price?: number | null
          unit_of_measure?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_purchase_request_items_pr_id_fkey"
            columns: ["pr_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_requests"
            referencedColumns: ["pr_id"]
          },
        ]
      }
      prc_purchase_requests: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          currency: string
          department_id: string | null
          idempotency_key: string | null
          justification: string | null
          notes: string | null
          pr_id: string
          pr_number: string
          priority: string
          requester_id: string
          required_date: string | null
          sent_at: string | null
          source: string | null
          status: string
          supplier_name: string | null
          supplier_party_id: string | null
          supplier_phone: string | null
          title: string | null
          total_estimated_value: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          currency?: string
          department_id?: string | null
          idempotency_key?: string | null
          justification?: string | null
          notes?: string | null
          pr_id?: string
          pr_number: string
          priority?: string
          requester_id: string
          required_date?: string | null
          sent_at?: string | null
          source?: string | null
          status?: string
          supplier_name?: string | null
          supplier_party_id?: string | null
          supplier_phone?: string | null
          title?: string | null
          total_estimated_value?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          currency?: string
          department_id?: string | null
          idempotency_key?: string | null
          justification?: string | null
          notes?: string | null
          pr_id?: string
          pr_number?: string
          priority?: string
          requester_id?: string
          required_date?: string | null
          sent_at?: string | null
          source?: string | null
          status?: string
          supplier_name?: string | null
          supplier_party_id?: string | null
          supplier_phone?: string | null
          title?: string | null
          total_estimated_value?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      prc_quotation_documents: {
        Row: {
          company_id: string
          created_at: string
          document_id: string
          document_type: string
          file_url: string
          quotation_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          document_id?: string
          document_type: string
          file_url: string
          quotation_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          document_id?: string
          document_type?: string
          file_url?: string
          quotation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_quotation_documents_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "prc_quotations"
            referencedColumns: ["quotation_id"]
          },
        ]
      }
      prc_quotation_items: {
        Row: {
          availability: string | null
          company_id: string
          created_at: string
          discount_amount: number | null
          discount_percentage: number | null
          lead_time_days: number | null
          net_unit_price: number
          offered_quantity: number
          product_id: string | null
          quotation_id: string
          quotation_item_id: string
          remarks: string | null
          rfq_item_id: string | null
          tax_amount: number | null
          tax_percentage: number | null
          total_price: number
          unit_of_measure: string
          unit_price: number
          updated_at: string
          vendor_notes: string | null
          vendor_sku: string | null
          warranty_days: number | null
        }
        ComputedFields: never
        Insert: {
          availability?: string | null
          company_id: string
          created_at?: string
          discount_amount?: number | null
          discount_percentage?: number | null
          lead_time_days?: number | null
          net_unit_price: number
          offered_quantity: number
          product_id?: string | null
          quotation_id: string
          quotation_item_id?: string
          remarks?: string | null
          rfq_item_id?: string | null
          tax_amount?: number | null
          tax_percentage?: number | null
          total_price: number
          unit_of_measure: string
          unit_price: number
          updated_at?: string
          vendor_notes?: string | null
          vendor_sku?: string | null
          warranty_days?: number | null
        }
        Update: {
          availability?: string | null
          company_id?: string
          created_at?: string
          discount_amount?: number | null
          discount_percentage?: number | null
          lead_time_days?: number | null
          net_unit_price?: number
          offered_quantity?: number
          product_id?: string | null
          quotation_id?: string
          quotation_item_id?: string
          remarks?: string | null
          rfq_item_id?: string | null
          tax_amount?: number | null
          tax_percentage?: number | null
          total_price?: number
          unit_of_measure?: string
          unit_price?: number
          updated_at?: string
          vendor_notes?: string | null
          vendor_sku?: string | null
          warranty_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_quotation_items_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prc_quotation_items_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prc_quotation_items_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "prc_quotation_items_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "prc_quotation_items_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "prc_quotations"
            referencedColumns: ["quotation_id"]
          },
          {
            foreignKeyName: "prc_quotation_items_rfq_item_id_fkey"
            columns: ["rfq_item_id"]
            isOneToOne: false
            referencedRelation: "prc_rfq_items"
            referencedColumns: ["rfq_item_id"]
          },
        ]
      }
      prc_quotation_revisions: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          currency: string
          delivery_lead_time_days: number | null
          discount_amount: number
          exchange_rate: number
          id: string
          items_snapshot: NonNullable<Json>
          notes: string | null
          quotation_id: string
          revision_number: number
          status: string
          subtotal: number
          tax_amount: number
          terms_and_conditions: string | null
          total_amount: number
          warranty_days: number | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          currency?: string
          delivery_lead_time_days?: number | null
          discount_amount?: number
          exchange_rate?: number
          id?: string
          items_snapshot?: NonNullable<Json>
          notes?: string | null
          quotation_id: string
          revision_number?: number
          status?: string
          subtotal?: number
          tax_amount?: number
          terms_and_conditions?: string | null
          total_amount?: number
          warranty_days?: number | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          delivery_lead_time_days?: number | null
          discount_amount?: number
          exchange_rate?: number
          id?: string
          items_snapshot?: NonNullable<Json>
          notes?: string | null
          quotation_id?: string
          revision_number?: number
          status?: string
          subtotal?: number
          tax_amount?: number
          terms_and_conditions?: string | null
          total_amount?: number
          warranty_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_quotation_revisions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prc_quotation_revisions_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "prc_quotations"
            referencedColumns: ["quotation_id"]
          },
        ]
      }
      prc_quotations: {
        Row: {
          company_id: string
          converted_at: string | null
          converted_by: string | null
          converted_po_id: string | null
          created_at: string
          currency: string
          current_revision_number: number | null
          delivery_lead_time_days: number | null
          discount_amount: number | null
          exchange_rate: number | null
          notes: string | null
          payment_terms: string | null
          quotation_id: string
          quotation_number: string | null
          rfq_id: string | null
          status: string
          subtotal: number | null
          supplier_id: string
          tax_amount: number | null
          terms_and_conditions: string | null
          total_amount: number | null
          updated_at: string
          valid_until: string | null
          warranty_terms: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          converted_at?: string | null
          converted_by?: string | null
          converted_po_id?: string | null
          created_at?: string
          currency?: string
          current_revision_number?: number | null
          delivery_lead_time_days?: number | null
          discount_amount?: number | null
          exchange_rate?: number | null
          notes?: string | null
          payment_terms?: string | null
          quotation_id?: string
          quotation_number?: string | null
          rfq_id?: string | null
          status?: string
          subtotal?: number | null
          supplier_id: string
          tax_amount?: number | null
          terms_and_conditions?: string | null
          total_amount?: number | null
          updated_at?: string
          valid_until?: string | null
          warranty_terms?: string | null
        }
        Update: {
          company_id?: string
          converted_at?: string | null
          converted_by?: string | null
          converted_po_id?: string | null
          created_at?: string
          currency?: string
          current_revision_number?: number | null
          delivery_lead_time_days?: number | null
          discount_amount?: number | null
          exchange_rate?: number | null
          notes?: string | null
          payment_terms?: string | null
          quotation_id?: string
          quotation_number?: string | null
          rfq_id?: string | null
          status?: string
          subtotal?: number | null
          supplier_id?: string
          tax_amount?: number | null
          terms_and_conditions?: string | null
          total_amount?: number | null
          updated_at?: string
          valid_until?: string | null
          warranty_terms?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_quotations_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "prc_rfqs"
            referencedColumns: ["rfq_id"]
          },
          {
            foreignKeyName: "prc_quotations_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_rfq_evaluation_items: {
        Row: {
          awarded_quantity: number
          awarded_quotation_item_id: string
          company_id: string
          created_at: string
          evaluation_id: string
          evaluation_item_id: string
          reason_for_selection: string | null
          rfq_item_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          awarded_quantity: number
          awarded_quotation_item_id: string
          company_id: string
          created_at?: string
          evaluation_id: string
          evaluation_item_id?: string
          reason_for_selection?: string | null
          rfq_item_id: string
          updated_at?: string
        }
        Update: {
          awarded_quantity?: number
          awarded_quotation_item_id?: string
          company_id?: string
          created_at?: string
          evaluation_id?: string
          evaluation_item_id?: string
          reason_for_selection?: string | null
          rfq_item_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_rfq_evaluation_items_awarded_quotation_item_id_fkey"
            columns: ["awarded_quotation_item_id"]
            isOneToOne: false
            referencedRelation: "prc_quotation_items"
            referencedColumns: ["quotation_item_id"]
          },
          {
            foreignKeyName: "prc_rfq_evaluation_items_evaluation_id_fkey"
            columns: ["evaluation_id"]
            isOneToOne: false
            referencedRelation: "prc_rfq_evaluations"
            referencedColumns: ["evaluation_id"]
          },
          {
            foreignKeyName: "prc_rfq_evaluation_items_rfq_item_id_fkey"
            columns: ["rfq_item_id"]
            isOneToOne: false
            referencedRelation: "prc_rfq_items"
            referencedColumns: ["rfq_item_id"]
          },
        ]
      }
      prc_rfq_evaluation_scores: {
        Row: {
          company_id: string
          created_at: string
          delivery_score: number | null
          evaluation_id: string
          is_recommended: boolean | null
          price_score: number | null
          quotation_id: string
          rank: number | null
          score_id: string
          technical_score: number | null
          total_score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          delivery_score?: number | null
          evaluation_id: string
          is_recommended?: boolean | null
          price_score?: number | null
          quotation_id: string
          rank?: number | null
          score_id?: string
          technical_score?: number | null
          total_score?: number | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          delivery_score?: number | null
          evaluation_id?: string
          is_recommended?: boolean | null
          price_score?: number | null
          quotation_id?: string
          rank?: number | null
          score_id?: string
          technical_score?: number | null
          total_score?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_rfq_evaluation_scores_evaluation_id_fkey"
            columns: ["evaluation_id"]
            isOneToOne: false
            referencedRelation: "prc_rfq_evaluations"
            referencedColumns: ["evaluation_id"]
          },
          {
            foreignKeyName: "prc_rfq_evaluation_scores_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "prc_quotations"
            referencedColumns: ["quotation_id"]
          },
        ]
      }
      prc_rfq_evaluations: {
        Row: {
          company_id: string
          created_at: string
          evaluation_date: string | null
          evaluation_id: string
          evaluator_id: string
          justification: string | null
          rfq_id: string
          selected_quotation_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          evaluation_date?: string | null
          evaluation_id?: string
          evaluator_id: string
          justification?: string | null
          rfq_id: string
          selected_quotation_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          evaluation_date?: string | null
          evaluation_id?: string
          evaluator_id?: string
          justification?: string | null
          rfq_id?: string
          selected_quotation_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_rfq_evaluations_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "prc_rfqs"
            referencedColumns: ["rfq_id"]
          },
          {
            foreignKeyName: "prc_rfq_evaluations_selected_quotation_id_fkey"
            columns: ["selected_quotation_id"]
            isOneToOne: false
            referencedRelation: "prc_quotations"
            referencedColumns: ["quotation_id"]
          },
        ]
      }
      prc_rfq_items: {
        Row: {
          company_id: string
          created_at: string
          description: string
          notes: string | null
          oem_number: string | null
          pr_item_id: string | null
          product_id: string | null
          quantity: number
          rfq_id: string
          rfq_item_id: string
          target_unit_price: number | null
          unit_of_measure: string
          updated_at: string
          vehicle_make: string | null
          vehicle_model: string | null
          vehicle_year: number | null
          vin_number: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          description: string
          notes?: string | null
          oem_number?: string | null
          pr_item_id?: string | null
          product_id?: string | null
          quantity: number
          rfq_id: string
          rfq_item_id?: string
          target_unit_price?: number | null
          unit_of_measure: string
          updated_at?: string
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_year?: number | null
          vin_number?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          description?: string
          notes?: string | null
          oem_number?: string | null
          pr_item_id?: string | null
          product_id?: string | null
          quantity?: number
          rfq_id?: string
          rfq_item_id?: string
          target_unit_price?: number | null
          unit_of_measure?: string
          updated_at?: string
          vehicle_make?: string | null
          vehicle_model?: string | null
          vehicle_year?: number | null
          vin_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_rfq_items_pr_item_id_fkey"
            columns: ["pr_item_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_request_items"
            referencedColumns: ["pr_item_id"]
          },
          {
            foreignKeyName: "prc_rfq_items_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prc_rfq_items_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prc_rfq_items_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "prc_rfq_items_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "prc_rfq_items_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "prc_rfqs"
            referencedColumns: ["rfq_id"]
          },
        ]
      }
      prc_rfq_suppliers: {
        Row: {
          company_id: string
          invited_at: string
          responded_at: string | null
          rfq_id: string
          rfq_supplier_id: string
          status: string
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          invited_at?: string
          responded_at?: string | null
          rfq_id: string
          rfq_supplier_id?: string
          status?: string
          supplier_id: string
        }
        Update: {
          company_id?: string
          invited_at?: string
          responded_at?: string | null
          rfq_id?: string
          rfq_supplier_id?: string
          status?: string
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_rfq_suppliers_rfq_id_fkey"
            columns: ["rfq_id"]
            isOneToOne: false
            referencedRelation: "prc_rfqs"
            referencedColumns: ["rfq_id"]
          },
          {
            foreignKeyName: "prc_rfq_suppliers_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_rfqs: {
        Row: {
          buyer_id: string
          company_id: string
          created_at: string
          delivery_date: string | null
          rfq_id: string
          rfq_number: string
          status: string
          submission_deadline: string
          terms_and_conditions: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          company_id: string
          created_at?: string
          delivery_date?: string | null
          rfq_id?: string
          rfq_number: string
          status?: string
          submission_deadline: string
          terms_and_conditions?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          buyer_id?: string
          company_id?: string
          created_at?: string
          delivery_date?: string | null
          rfq_id?: string
          rfq_number?: string
          status?: string
          submission_deadline?: string
          terms_and_conditions?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      prc_supplier_addresses: {
        Row: {
          address_id: string
          address_line_1: string
          address_line_2: string | null
          address_type: string
          city: string
          company_id: string
          country: string
          created_at: string
          is_primary: boolean | null
          state: string | null
          supplier_id: string
          zip_code: string | null
        }
        ComputedFields: never
        Insert: {
          address_id?: string
          address_line_1: string
          address_line_2?: string | null
          address_type: string
          city: string
          company_id: string
          country: string
          created_at?: string
          is_primary?: boolean | null
          state?: string | null
          supplier_id: string
          zip_code?: string | null
        }
        Update: {
          address_id?: string
          address_line_1?: string
          address_line_2?: string | null
          address_type?: string
          city?: string
          company_id?: string
          country?: string
          created_at?: string
          is_primary?: boolean | null
          state?: string | null
          supplier_id?: string
          zip_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_addresses_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_bank_accounts: {
        Row: {
          account_name: string
          account_number: string
          bank_account_id: string
          bank_name: string
          branch_name: string | null
          company_id: string
          created_at: string
          currency: string
          iban: string | null
          is_primary: boolean | null
          supplier_id: string
          swift_code: string | null
        }
        ComputedFields: never
        Insert: {
          account_name: string
          account_number: string
          bank_account_id?: string
          bank_name: string
          branch_name?: string | null
          company_id: string
          created_at?: string
          currency?: string
          iban?: string | null
          is_primary?: boolean | null
          supplier_id: string
          swift_code?: string | null
        }
        Update: {
          account_name?: string
          account_number?: string
          bank_account_id?: string
          bank_name?: string
          branch_name?: string | null
          company_id?: string
          created_at?: string
          currency?: string
          iban?: string | null
          is_primary?: boolean | null
          supplier_id?: string
          swift_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_bank_accounts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_capabilities: {
        Row: {
          capability_id: string
          capability_name: string
          company_id: string
          created_at: string
          description: string | null
          supplier_id: string
          verified: boolean | null
        }
        ComputedFields: never
        Insert: {
          capability_id?: string
          capability_name: string
          company_id: string
          created_at?: string
          description?: string | null
          supplier_id: string
          verified?: boolean | null
        }
        Update: {
          capability_id?: string
          capability_name?: string
          company_id?: string
          created_at?: string
          description?: string | null
          supplier_id?: string
          verified?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_capabilities_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_categories: {
        Row: {
          category_id: string
          company_id: string
          created_at: string
          description: string | null
          name: string
          parent_category_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string
          company_id: string
          created_at?: string
          description?: string | null
          name: string
          parent_category_id?: string | null
          updated_at?: string
        }
        Update: {
          category_id?: string
          company_id?: string
          created_at?: string
          description?: string | null
          name?: string
          parent_category_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_categories_parent_category_id_fkey"
            columns: ["parent_category_id"]
            isOneToOne: false
            referencedRelation: "prc_supplier_categories"
            referencedColumns: ["category_id"]
          },
        ]
      }
      prc_supplier_contacts: {
        Row: {
          company_id: string
          contact_id: string
          created_at: string
          department: string | null
          email: string | null
          first_name: string
          is_primary: boolean | null
          last_name: string
          phone: string | null
          supplier_id: string
          title: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contact_id?: string
          created_at?: string
          department?: string | null
          email?: string | null
          first_name: string
          is_primary?: boolean | null
          last_name: string
          phone?: string | null
          supplier_id: string
          title?: string | null
        }
        Update: {
          company_id?: string
          contact_id?: string
          created_at?: string
          department?: string | null
          email?: string | null
          first_name?: string
          is_primary?: boolean | null
          last_name?: string
          phone?: string | null
          supplier_id?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_contacts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_contracts: {
        Row: {
          company_id: string
          contract_id: string
          contract_number: string
          created_at: string
          currency: string | null
          end_date: string | null
          start_date: string
          status: string
          supplier_id: string
          title: string
          updated_at: string
          value: number | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          contract_id?: string
          contract_number: string
          created_at?: string
          currency?: string | null
          end_date?: string | null
          start_date: string
          status?: string
          supplier_id: string
          title: string
          updated_at?: string
          value?: number | null
        }
        Update: {
          company_id?: string
          contract_id?: string
          contract_number?: string
          created_at?: string
          currency?: string | null
          end_date?: string | null
          start_date?: string
          status?: string
          supplier_id?: string
          title?: string
          updated_at?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_contracts_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_documents: {
        Row: {
          company_id: string
          created_at: string
          document_id: string
          document_type: string
          expiry_date: string | null
          file_url: string
          is_verified: boolean | null
          issue_date: string | null
          reminder_days: number[] | null
          supplier_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          document_id?: string
          document_type: string
          expiry_date?: string | null
          file_url: string
          is_verified?: boolean | null
          issue_date?: string | null
          reminder_days?: number[] | null
          supplier_id: string
          title: string
        }
        Update: {
          company_id?: string
          created_at?: string
          document_id?: string
          document_type?: string
          expiry_date?: string | null
          file_url?: string
          is_verified?: boolean | null
          issue_date?: string | null
          reminder_days?: number[] | null
          supplier_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_documents_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_metrics: {
        Row: {
          calculated_at: string
          company_id: string
          metric_id: string
          on_time_delivery_rate: number | null
          period_end: string
          period_start: string
          price_variance_avg: number | null
          quality_acceptance_rate: number | null
          rfq_response_rate: number | null
          supplier_id: string
        }
        ComputedFields: never
        Insert: {
          calculated_at?: string
          company_id: string
          metric_id?: string
          on_time_delivery_rate?: number | null
          period_end: string
          period_start: string
          price_variance_avg?: number | null
          quality_acceptance_rate?: number | null
          rfq_response_rate?: number | null
          supplier_id: string
        }
        Update: {
          calculated_at?: string
          company_id?: string
          metric_id?: string
          on_time_delivery_rate?: number | null
          period_end?: string
          period_start?: string
          price_variance_avg?: number | null
          quality_acceptance_rate?: number | null
          rfq_response_rate?: number | null
          supplier_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_metrics_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_prices: {
        Row: {
          company_id: string
          created_at: string
          currency: string
          discount: number | null
          effective_from: string
          effective_to: string | null
          minimum_quantity: number
          price_id: string
          status: string
          supplier_product_id: string
          tax_percentage: number | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          currency?: string
          discount?: number | null
          effective_from?: string
          effective_to?: string | null
          minimum_quantity?: number
          price_id?: string
          status?: string
          supplier_product_id: string
          tax_percentage?: number | null
          unit_price: number
        }
        Update: {
          company_id?: string
          created_at?: string
          currency?: string
          discount?: number | null
          effective_from?: string
          effective_to?: string | null
          minimum_quantity?: number
          price_id?: string
          status?: string
          supplier_product_id?: string
          tax_percentage?: number | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_prices_supplier_product_id_fkey"
            columns: ["supplier_product_id"]
            isOneToOne: false
            referencedRelation: "prc_supplier_products"
            referencedColumns: ["supplier_product_id"]
          },
        ]
      }
      prc_supplier_products: {
        Row: {
          barcode: string | null
          company_id: string
          created_at: string
          default_currency: string
          default_tax: string | null
          is_active: boolean | null
          lead_time_days: number
          minimum_order_quantity: number
          order_multiple: number
          preferred_supplier: boolean | null
          preferred_warehouse: string | null
          priority: number | null
          product_id: string
          supplier_id: string
          supplier_part_number: string | null
          supplier_product_id: string
          supplier_sku: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          company_id: string
          created_at?: string
          default_currency?: string
          default_tax?: string | null
          is_active?: boolean | null
          lead_time_days?: number
          minimum_order_quantity?: number
          order_multiple?: number
          preferred_supplier?: boolean | null
          preferred_warehouse?: string | null
          priority?: number | null
          product_id: string
          supplier_id: string
          supplier_part_number?: string | null
          supplier_product_id?: string
          supplier_sku?: string | null
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          company_id?: string
          created_at?: string
          default_currency?: string
          default_tax?: string | null
          is_active?: boolean | null
          lead_time_days?: number
          minimum_order_quantity?: number
          order_multiple?: number
          preferred_supplier?: boolean | null
          preferred_warehouse?: string | null
          priority?: number | null
          product_id?: string
          supplier_id?: string
          supplier_part_number?: string | null
          supplier_product_id?: string
          supplier_sku?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_products_company_product_fk"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "prc_supplier_products_company_product_fk"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "prc_supplier_products_company_product_fk"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["company_id", "product_id"]
          },
          {
            foreignKeyName: "prc_supplier_products_company_supplier_fk"
            columns: ["company_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["company_id", "supplier_id"]
          },
          {
            foreignKeyName: "prc_supplier_products_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prc_supplier_products_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prc_supplier_products_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "prc_supplier_products_product_id_fk"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "prc_supplier_products_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_scores: {
        Row: {
          company_id: string
          delivery_score: number | null
          flexibility_score: number | null
          last_evaluated_at: string | null
          overall_score: number | null
          price_score: number | null
          quality_score: number | null
          response_score: number | null
          score_id: string
          supplier_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          delivery_score?: number | null
          flexibility_score?: number | null
          last_evaluated_at?: string | null
          overall_score?: number | null
          price_score?: number | null
          quality_score?: number | null
          response_score?: number | null
          score_id?: string
          supplier_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          delivery_score?: number | null
          flexibility_score?: number | null
          last_evaluated_at?: string | null
          overall_score?: number | null
          price_score?: number | null
          quality_score?: number | null
          response_score?: number | null
          score_id?: string
          supplier_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_scores_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: true
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_sla_violations: {
        Row: {
          actual_value: number
          company_id: string
          created_at: string
          notes: string | null
          penalty_applied: boolean | null
          reference_id: string
          reference_type: string
          sla_id: string
          supplier_id: string
          violation_date: string
          violation_id: string
        }
        ComputedFields: never
        Insert: {
          actual_value: number
          company_id: string
          created_at?: string
          notes?: string | null
          penalty_applied?: boolean | null
          reference_id: string
          reference_type: string
          sla_id: string
          supplier_id: string
          violation_date?: string
          violation_id?: string
        }
        Update: {
          actual_value?: number
          company_id?: string
          created_at?: string
          notes?: string | null
          penalty_applied?: boolean | null
          reference_id?: string
          reference_type?: string
          sla_id?: string
          supplier_id?: string
          violation_date?: string
          violation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_sla_violations_sla_id_fkey"
            columns: ["sla_id"]
            isOneToOne: false
            referencedRelation: "prc_supplier_slas"
            referencedColumns: ["sla_id"]
          },
          {
            foreignKeyName: "prc_supplier_sla_violations_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_slas: {
        Row: {
          company_id: string
          created_at: string
          is_active: boolean
          penalty_percentage: number | null
          sla_id: string
          sla_name: string
          supplier_id: string
          target_value: number
          updated_at: string
          warning_threshold: number | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          is_active?: boolean
          penalty_percentage?: number | null
          sla_id?: string
          sla_name: string
          supplier_id: string
          target_value: number
          updated_at?: string
          warning_threshold?: number | null
        }
        Update: {
          company_id?: string
          created_at?: string
          is_active?: boolean
          penalty_percentage?: number | null
          sla_id?: string
          sla_name?: string
          supplier_id?: string
          target_value?: number
          updated_at?: string
          warning_threshold?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_slas_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_supplier_terms: {
        Row: {
          company_id: string
          credit_days: number | null
          credit_limit: number | null
          delivery_method: string | null
          incoterm: string | null
          payment_terms: string
          penalty_rules: string | null
          return_policy: string | null
          shipping_terms: string | null
          supplier_id: string
          terms_id: string
          updated_at: string
          warranty_terms: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          credit_days?: number | null
          credit_limit?: number | null
          delivery_method?: string | null
          incoterm?: string | null
          payment_terms: string
          penalty_rules?: string | null
          return_policy?: string | null
          shipping_terms?: string | null
          supplier_id: string
          terms_id?: string
          updated_at?: string
          warranty_terms?: string | null
        }
        Update: {
          company_id?: string
          credit_days?: number | null
          credit_limit?: number | null
          delivery_method?: string | null
          incoterm?: string | null
          payment_terms?: string
          penalty_rules?: string | null
          return_policy?: string | null
          shipping_terms?: string | null
          supplier_id?: string
          terms_id?: string
          updated_at?: string
          warranty_terms?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_supplier_terms_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: true
            referencedRelation: "prc_suppliers"
            referencedColumns: ["supplier_id"]
          },
        ]
      }
      prc_suppliers: {
        Row: {
          api_enabled: boolean | null
          auto_po_enabled: boolean | null
          auto_rfq_enabled: boolean | null
          category_id: string | null
          city: string
          commercial_registration: string | null
          company_id: string
          country: string
          created_at: string
          currency: string
          edi_enabled: boolean | null
          initial_rating: number | null
          is_approved: boolean | null
          language: string
          legal_name: string
          party_id: string | null
          portal_enabled: boolean | null
          risk_level: string | null
          status: string
          supplier_code: string
          supplier_id: string
          supplier_type: string
          tax_number: string | null
          time_zone: string
          trade_name: string | null
          updated_at: string
          vat_number: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          api_enabled?: boolean | null
          auto_po_enabled?: boolean | null
          auto_rfq_enabled?: boolean | null
          category_id?: string | null
          city: string
          commercial_registration?: string | null
          company_id: string
          country: string
          created_at?: string
          currency?: string
          edi_enabled?: boolean | null
          initial_rating?: number | null
          is_approved?: boolean | null
          language?: string
          legal_name: string
          party_id?: string | null
          portal_enabled?: boolean | null
          risk_level?: string | null
          status?: string
          supplier_code: string
          supplier_id?: string
          supplier_type: string
          tax_number?: string | null
          time_zone?: string
          trade_name?: string | null
          updated_at?: string
          vat_number?: string | null
          website?: string | null
        }
        Update: {
          api_enabled?: boolean | null
          auto_po_enabled?: boolean | null
          auto_rfq_enabled?: boolean | null
          category_id?: string | null
          city?: string
          commercial_registration?: string | null
          company_id?: string
          country?: string
          created_at?: string
          currency?: string
          edi_enabled?: boolean | null
          initial_rating?: number | null
          is_approved?: boolean | null
          language?: string
          legal_name?: string
          party_id?: string | null
          portal_enabled?: boolean | null
          risk_level?: string | null
          status?: string
          supplier_code?: string
          supplier_id?: string
          supplier_type?: string
          tax_number?: string | null
          time_zone?: string
          trade_name?: string | null
          updated_at?: string
          vat_number?: string | null
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_prc_suppliers_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_prc_suppliers_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_prc_suppliers_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["company_id", "party_id"]
          },
          {
            foreignKeyName: "prc_suppliers_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "prc_supplier_categories"
            referencedColumns: ["category_id"]
          },
        ]
      }
      prc_three_way_matches: {
        Row: {
          company_id: string
          created_at: string
          discrepancy_details: Json | null
          invoice_id: string
          is_successful: boolean
          match_date: string
          match_id: string
          matched_by: string
          po_id: string
          resolution_notes: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          discrepancy_details?: Json | null
          invoice_id: string
          is_successful: boolean
          match_date?: string
          match_id?: string
          matched_by: string
          po_id: string
          resolution_notes?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          discrepancy_details?: Json | null
          invoice_id?: string
          is_successful?: boolean
          match_date?: string
          match_id?: string
          matched_by?: string
          po_id?: string
          resolution_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prc_three_way_matches_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_invoices"
            referencedColumns: ["invoice_id"]
          },
          {
            foreignKeyName: "prc_three_way_matches_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "prc_purchase_orders"
            referencedColumns: ["po_id"]
          },
        ]
      }
      procurement_audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          after_state: Json | null
          before_state: Json | null
          company_id: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          metadata: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          company_id: string
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          metadata?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          after_state?: Json | null
          before_state?: Json | null
          company_id?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "procurement_audit_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          company_id: string
          created_at: string
          deleted_at: string | null
          description: string | null
          id: string
          name: string
          parent_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          name: string
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_product_categories_parent"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      product_cost_cleanup_backup_wave73: {
        Row: {
          cleaned_at: string
          cleanup_method: string
          company_id: string
          name_ar: string | null
          new_cost_price: number
          old_cost_price: number
          product_id: string
          purchase_price: number | null
          sale_price: number | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          cleaned_at?: string
          cleanup_method: string
          company_id: string
          name_ar?: string | null
          new_cost_price: number
          old_cost_price: number
          product_id: string
          purchase_price?: number | null
          sale_price?: number | null
          sku?: string | null
        }
        Update: {
          cleaned_at?: string
          cleanup_method?: string
          company_id?: string
          name_ar?: string | null
          new_cost_price?: number
          old_cost_price?: number
          product_id?: string
          purchase_price?: number | null
          sale_price?: number | null
          sku?: string | null
        }
        Relationships: []
      }
      product_cost_cleanup_backup_wave75: {
        Row: {
          cleaned_at: string | null
          new_cost_price: number | null
          new_purchase_price: number | null
          old_cost_price: number | null
          old_purchase_price: number | null
          product_id: string
          reason: string | null
          sku: string | null
        }
        ComputedFields: never
        Insert: {
          cleaned_at?: string | null
          new_cost_price?: number | null
          new_purchase_price?: number | null
          old_cost_price?: number | null
          old_purchase_price?: number | null
          product_id: string
          reason?: string | null
          sku?: string | null
        }
        Update: {
          cleaned_at?: string | null
          new_cost_price?: number | null
          new_purchase_price?: number | null
          old_cost_price?: number | null
          old_purchase_price?: number | null
          product_id?: string
          reason?: string | null
          sku?: string | null
        }
        Relationships: []
      }
      product_cross_references: {
        Row: {
          alternative_product_id: string
          base_product_id: string
          company_id: string
          confidence: number
          created_at: string
          created_by: string | null
          id: string
          match_quality: string | null
          notes: string | null
          relationship_type: string
          reviewed_at: string | null
          reviewed_by: string | null
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alternative_product_id: string
          base_product_id: string
          company_id: string
          confidence?: number
          created_at?: string
          created_by?: string | null
          id?: string
          match_quality?: string | null
          notes?: string | null
          relationship_type?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          alternative_product_id?: string
          base_product_id?: string
          company_id?: string
          confidence?: number
          created_at?: string
          created_by?: string | null
          id?: string
          match_quality?: string | null
          notes?: string | null
          relationship_type?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_cross_references_alternative_product_id_fkey"
            columns: ["alternative_product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_cross_references_alternative_product_id_fkey"
            columns: ["alternative_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_cross_references_alternative_product_id_fkey"
            columns: ["alternative_product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_cross_references_alternative_product_id_fkey"
            columns: ["alternative_product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_cross_references_base_product_id_fkey"
            columns: ["base_product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_cross_references_base_product_id_fkey"
            columns: ["base_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_cross_references_base_product_id_fkey"
            columns: ["base_product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_cross_references_base_product_id_fkey"
            columns: ["base_product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_cross_references_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      product_efa_alt: {
        Row: {
          created_at: string | null
          efa_code: string
          matched_by: string | null
          product_id: string
          variant: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          efa_code: string
          matched_by?: string | null
          product_id: string
          variant?: string | null
        }
        Update: {
          created_at?: string | null
          efa_code?: string
          matched_by?: string | null
          product_id?: string
          variant?: string | null
        }
        Relationships: []
      }
      product_efa_map: {
        Row: {
          created_at: string | null
          efa_code: string
          efa_name: string | null
          notes: string | null
          product_id: string
          source: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          efa_code: string
          efa_name?: string | null
          notes?: string | null
          product_id: string
          source?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          efa_code?: string
          efa_name?: string | null
          notes?: string | null
          product_id?: string
          source?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      product_fitment: {
        Row: {
          company_id: string
          created_at: string
          deleted_at: string | null
          id: string
          notes: string | null
          product_id: string
          updated_at: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          product_id: string
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          notes?: string | null
          product_id?: string
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_product_fitment_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_fitment_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_fitment_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_fitment_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_fitment_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_fitment_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      product_kit_items: {
        Row: {
          company_id: string
          component_product_id: string
          created_at: string
          id: string
          kit_product_id: string
          quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          component_product_id: string
          created_at?: string
          id?: string
          kit_product_id: string
          quantity: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          component_product_id?: string
          created_at?: string
          id?: string
          kit_product_id?: string
          quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_product_kit_items_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_kit_items_component_product_id_fkey"
            columns: ["component_product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_kit_items_component_product_id_fkey"
            columns: ["component_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_kit_items_component_product_id_fkey"
            columns: ["component_product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_kit_items_component_product_id_fkey"
            columns: ["component_product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_kit_items_kit_product_id_fkey"
            columns: ["kit_product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_kit_items_kit_product_id_fkey"
            columns: ["kit_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_kit_items_kit_product_id_fkey"
            columns: ["kit_product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_kit_items_kit_product_id_fkey"
            columns: ["kit_product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
        ]
      }
      product_search_numbers: {
        Row: {
          company_id: string
          created_at: string | null
          id: string
          normalization_version: number
          normalized_number: string
          number_type: string
          original_number: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string | null
          id?: string
          normalization_version?: number
          normalized_number: string
          number_type: string
          original_number: string
          product_id: string
        }
        Update: {
          company_id?: string
          created_at?: string | null
          id?: string
          normalization_version?: number
          normalized_number?: string
          number_type?: string
          original_number?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_search_numbers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_search_numbers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_search_numbers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_search_numbers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_search_numbers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
        ]
      }
      product_stock: {
        Row: {
          company_id: string
          damaged_quantity: number
          id: string
          product_id: string
          quantity: number
          reserved_quantity: number
          updated_at: string
          updated_by: string | null
          warehouse_id: string
          weighted_avg_cost: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          damaged_quantity?: number
          id?: string
          product_id: string
          quantity?: number
          reserved_quantity?: number
          updated_at?: string
          updated_by?: string | null
          warehouse_id: string
          weighted_avg_cost?: number
        }
        Update: {
          company_id?: string
          damaged_quantity?: number
          id?: string
          product_id?: string
          quantity?: number
          reserved_quantity?: number
          updated_at?: string
          updated_by?: string | null
          warehouse_id?: string
          weighted_avg_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "fk_product_stock_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_product_stock_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_product_stock_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_product_stock_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["company_id", "product_id"]
          },
          {
            foreignKeyName: "fk_product_stock_company_warehouse"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      product_stock_wac_backup_wave75: {
        Row: {
          cleaned_at: string | null
          new_quantity: number | null
          new_weighted_avg_cost: number | null
          old_quantity: number | null
          old_weighted_avg_cost: number | null
          product_id: string | null
          product_stock_id: string
          reason: string | null
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          cleaned_at?: string | null
          new_quantity?: number | null
          new_weighted_avg_cost?: number | null
          old_quantity?: number | null
          old_weighted_avg_cost?: number | null
          product_id?: string | null
          product_stock_id: string
          reason?: string | null
          warehouse_id?: string | null
        }
        Update: {
          cleaned_at?: string | null
          new_quantity?: number | null
          new_weighted_avg_cost?: number | null
          old_quantity?: number | null
          old_weighted_avg_cost?: number | null
          product_id?: string | null
          product_stock_id?: string
          reason?: string | null
          warehouse_id?: string | null
        }
        Relationships: []
      }
      product_supplier_prices: {
        Row: {
          company_id: string
          cost_price: number
          created_at: string
          created_by: string | null
          currency_code: string | null
          id: string
          lead_time_days: number | null
          notes: string | null
          product_id: string
          supplier_id: string
          supplier_part_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          cost_price: number
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          id?: string
          lead_time_days?: number | null
          notes?: string | null
          product_id: string
          supplier_id: string
          supplier_part_number?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          cost_price?: number
          created_at?: string
          created_by?: string | null
          currency_code?: string | null
          id?: string
          lead_time_days?: number | null
          notes?: string | null
          product_id?: string
          supplier_id?: string
          supplier_part_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_supplier_prices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_supplier_prices_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "product_supplier_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_supplier_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_supplier_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_supplier_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_supplier_prices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_supplier_prices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_supplier_prices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      product_uoms: {
        Row: {
          conversion_factor: number
          created_at: string | null
          id: string
          product_id: string | null
          uom_name: string
        }
        ComputedFields: never
        Insert: {
          conversion_factor: number
          created_at?: string | null
          id?: string
          product_id?: string | null
          uom_name: string
        }
        Update: {
          conversion_factor?: number
          created_at?: string | null
          id?: string
          product_id?: string | null
          uom_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_uoms_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_uoms_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_uoms_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "product_uoms_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
        ]
      }
      products: {
        Row: {
          alternative_numbers: string | null
          barcode: string | null
          brand: string | null
          category_id: string | null
          classification_reviewed_at: string | null
          classification_reviewed_by: string | null
          classification_status: string
          company_id: string
          core_charge_amount: number | null
          cost_price: number
          created_at: string
          deleted_at: string | null
          description: string | null
          global_search_text: string | null
          has_core_charge: boolean | null
          id: string
          image_url: string | null
          is_core: boolean
          is_kit: boolean | null
          item_type: string
          location: string | null
          min_stock_level: number
          name_ar: string
          normalized_search_text: string | null
          origin_country: string | null
          part_number: string | null
          purchase_price: number
          quality_grade: string | null
          sale_price: number
          search_vector: unknown
          size: string | null
          sku: string
          specifications: string | null
          status: string
          unit: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          alternative_numbers?: string | null
          barcode?: string | null
          brand?: string | null
          category_id?: string | null
          classification_reviewed_at?: string | null
          classification_reviewed_by?: string | null
          classification_status?: string
          company_id: string
          core_charge_amount?: number | null
          cost_price?: number
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          global_search_text?: never
          has_core_charge?: boolean | null
          id?: string
          image_url?: string | null
          is_core?: boolean
          is_kit?: boolean | null
          item_type?: string
          location?: string | null
          min_stock_level?: number
          name_ar: string
          normalized_search_text?: never
          origin_country?: string | null
          part_number?: string | null
          purchase_price?: number
          quality_grade?: string | null
          sale_price?: number
          search_vector?: unknown
          size?: string | null
          sku: string
          specifications?: string | null
          status?: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          alternative_numbers?: string | null
          barcode?: string | null
          brand?: string | null
          category_id?: string | null
          classification_reviewed_at?: string | null
          classification_reviewed_by?: string | null
          classification_status?: string
          company_id?: string
          core_charge_amount?: number | null
          cost_price?: number
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          global_search_text?: never
          has_core_charge?: boolean | null
          id?: string
          image_url?: string | null
          is_core?: boolean
          is_kit?: boolean | null
          item_type?: string
          location?: string | null
          min_stock_level?: number
          name_ar?: string
          normalized_search_text?: never
          origin_country?: string | null
          part_number?: string | null
          purchase_price?: number
          quality_grade?: string | null
          sale_price?: number
          search_vector?: unknown
          size?: string | null
          sku?: string
          specifications?: string | null
          status?: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      purchase_quotation_shipments: {
        Row: {
          actual_arrival_date: string | null
          cargo_description: string | null
          company_id: string
          created_at: string
          created_by: string | null
          destination_branch_id: string | null
          destination_city: string
          destination_hub: string | null
          destination_warehouse_id: string | null
          driver_name: string | null
          driver_phone: string | null
          expected_arrival_date: string | null
          id: string
          notes: string | null
          origin_city: string
          origin_hub: string | null
          parcel_count: number
          payment_method: string
          quotation_id: string
          received_by: string | null
          received_date: string | null
          requesting_branch_id: string | null
          route_code: string | null
          shipping_company_name: string
          shipping_cost: number
          shipping_currency: string
          shipping_date: string | null
          shipping_office_address: string | null
          shipping_office_phone: string | null
          timeline: NonNullable<Json>
          tracking_status: string
          updated_at: string
          vehicle_plate_number: string | null
          vehicle_type: string | null
          waybill_number: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          actual_arrival_date?: string | null
          cargo_description?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          destination_branch_id?: string | null
          destination_city?: string
          destination_hub?: string | null
          destination_warehouse_id?: string | null
          driver_name?: string | null
          driver_phone?: string | null
          expected_arrival_date?: string | null
          id?: string
          notes?: string | null
          origin_city?: string
          origin_hub?: string | null
          parcel_count?: number
          payment_method?: string
          quotation_id: string
          received_by?: string | null
          received_date?: string | null
          requesting_branch_id?: string | null
          route_code?: string | null
          shipping_company_name: string
          shipping_cost?: number
          shipping_currency?: string
          shipping_date?: string | null
          shipping_office_address?: string | null
          shipping_office_phone?: string | null
          timeline?: NonNullable<Json>
          tracking_status?: string
          updated_at?: string
          vehicle_plate_number?: string | null
          vehicle_type?: string | null
          waybill_number: string
          weight_kg?: number | null
        }
        Update: {
          actual_arrival_date?: string | null
          cargo_description?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          destination_branch_id?: string | null
          destination_city?: string
          destination_hub?: string | null
          destination_warehouse_id?: string | null
          driver_name?: string | null
          driver_phone?: string | null
          expected_arrival_date?: string | null
          id?: string
          notes?: string | null
          origin_city?: string
          origin_hub?: string | null
          parcel_count?: number
          payment_method?: string
          quotation_id?: string
          received_by?: string | null
          received_date?: string | null
          requesting_branch_id?: string | null
          route_code?: string | null
          shipping_company_name?: string
          shipping_cost?: number
          shipping_currency?: string
          shipping_date?: string | null
          shipping_office_address?: string | null
          shipping_office_phone?: string | null
          timeline?: NonNullable<Json>
          tracking_status?: string
          updated_at?: string
          vehicle_plate_number?: string | null
          vehicle_type?: string | null
          waybill_number?: string
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_quotation_shipments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_quotation_shipments_destination_branch_id_fkey"
            columns: ["destination_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_quotation_shipments_destination_warehouse_id_fkey"
            columns: ["destination_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_quotation_shipments_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_quotation_shipments_requesting_branch_id_fkey"
            columns: ["requesting_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      quotation_items: {
        Row: {
          company_id: string
          created_at: string
          description: string
          discount_percent: number | null
          id: string
          notes: string | null
          product_id: string | null
          quantity: number
          quotation_id: string
          sort_order: number | null
          total: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          description: string
          discount_percent?: number | null
          id?: string
          notes?: string | null
          product_id?: string | null
          quantity?: number
          quotation_id: string
          sort_order?: number | null
          total?: number
          unit_price?: number
        }
        Update: {
          company_id?: string
          created_at?: string
          description?: string
          discount_percent?: number | null
          id?: string
          notes?: string | null
          product_id?: string | null
          quantity?: number
          quotation_id?: string
          sort_order?: number | null
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "fk_quotation_items_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotation_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "quotation_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "quotation_items_quotation_id_fkey"
            columns: ["quotation_id"]
            isOneToOne: false
            referencedRelation: "quotations"
            referencedColumns: ["id"]
          },
        ]
      }
      quotations: {
        Row: {
          branch_id: string | null
          company_id: string
          converted_at: string | null
          converted_invoice_id: string | null
          created_at: string | null
          created_by: string | null
          currency_code: string | null
          deleted_at: string | null
          delivery_terms: string | null
          discount_amount: number | null
          exchange_rate: number | null
          id: string
          idempotency_key: string | null
          issue_date: string
          notes: string | null
          party_id: string | null
          payment_terms: string | null
          quotation_number: string
          rfq_group_id: string | null
          status: string
          subtotal: number
          tax_amount: number | null
          terms_and_conditions: string | null
          total_amount: number
          type: string
          updated_at: string | null
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          converted_at?: string | null
          converted_invoice_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          delivery_terms?: string | null
          discount_amount?: number | null
          exchange_rate?: number | null
          id?: string
          idempotency_key?: string | null
          issue_date?: string
          notes?: string | null
          party_id?: string | null
          payment_terms?: string | null
          quotation_number: string
          rfq_group_id?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number | null
          terms_and_conditions?: string | null
          total_amount?: number
          type: string
          updated_at?: string | null
          valid_until?: string | null
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          converted_at?: string | null
          converted_invoice_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          delivery_terms?: string | null
          discount_amount?: number | null
          exchange_rate?: number | null
          id?: string
          idempotency_key?: string | null
          issue_date?: string
          notes?: string | null
          party_id?: string | null
          payment_terms?: string | null
          quotation_number?: string
          rfq_group_id?: string | null
          status?: string
          subtotal?: number
          tax_amount?: number | null
          terms_and_conditions?: string | null
          total_amount?: number
          type?: string
          updated_at?: string | null
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_quotations_company_branch"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_quotations_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_quotations_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_quotations_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["company_id", "party_id"]
          },
          {
            foreignKeyName: "quotations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_converted_invoice_id_fkey"
            columns: ["converted_invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_converted_invoice_id_fkey"
            columns: ["converted_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotations_converted_invoice_id_fkey"
            columns: ["converted_invoice_id"]
            isOneToOne: false
            referencedRelation: "v_invoice_currency_audit"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_rent_runs: {
        Row: {
          amount: number
          base_amount: number
          branch_id: string
          company_id: string
          currency_code: string
          error_message: string | null
          exchange_rate: number
          executed_at: string
          id: string
          journal_entry_id: string | null
          period_month: string
          posting_date: string
          schedule_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          base_amount: number
          branch_id: string
          company_id: string
          currency_code: string
          error_message?: string | null
          exchange_rate: number
          executed_at?: string
          id?: string
          journal_entry_id?: string | null
          period_month: string
          posting_date: string
          schedule_id: string
          status: string
        }
        Update: {
          amount?: number
          base_amount?: number
          branch_id?: string
          company_id?: string
          currency_code?: string
          error_message?: string | null
          exchange_rate?: number
          executed_at?: string
          id?: string
          journal_entry_id?: string | null
          period_month?: string
          posting_date?: string
          schedule_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_rent_runs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_runs_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "active_journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_runs_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_runs_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "recurring_rent_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_rent_schedules: {
        Row: {
          amount: number
          branch_id: string
          company_id: string
          created_at: string
          created_by: string | null
          credit_account_id: string
          currency_code: string
          debit_account_id: string
          end_date: string | null
          id: string
          is_active: boolean
          last_posted_month: string | null
          name: string
          notes: string | null
          party_id: string | null
          start_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          company_id: string
          created_at?: string
          created_by?: string | null
          credit_account_id: string
          currency_code?: string
          debit_account_id: string
          end_date?: string | null
          id?: string
          is_active?: boolean
          last_posted_month?: string | null
          name: string
          notes?: string | null
          party_id?: string | null
          start_date?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          company_id?: string
          created_at?: string
          created_by?: string | null
          credit_account_id?: string
          currency_code?: string
          debit_account_id?: string
          end_date?: string | null
          id?: string
          is_active?: boolean
          last_posted_month?: string | null
          name?: string
          notes?: string | null
          party_id?: string | null
          start_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_rent_schedules_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_credit_account_id_fkey"
            columns: ["credit_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_credit_account_id_fkey"
            columns: ["credit_account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_debit_account_id_fkey"
            columns: ["debit_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_debit_account_id_fkey"
            columns: ["debit_account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_rent_schedules_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          created_at: string | null
          id: string
          permission: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          permission: string
          role: string
        }
        Update: {
          created_at?: string | null
          id?: string
          permission?: string
          role?: string
        }
        Relationships: []
      }
      security_alerts: {
        Row: {
          alert_type: string
          company_id: string | null
          details: NonNullable<Json>
          detected_at: string
          id: number
          resolution_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          source_ip: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          alert_type: string
          company_id?: string | null
          details?: NonNullable<Json>
          detected_at?: string
          id?: number
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          source_ip?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          alert_type?: string
          company_id?: string | null
          details?: NonNullable<Json>
          detected_at?: string
          id?: number
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          source_ip?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "security_alerts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      service_role_holders: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      shipping_companies: {
        Row: {
          address: string | null
          company_id: string
          created_at: string | null
          destination_city: string | null
          destination_hub: string | null
          id: string
          is_active: boolean | null
          name: string
          origin_city: string | null
          origin_hub: string | null
          phone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          company_id: string
          created_at?: string | null
          destination_city?: string | null
          destination_hub?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          origin_city?: string | null
          origin_hub?: string | null
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          company_id?: string
          created_at?: string | null
          destination_city?: string | null
          destination_hub?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          origin_city?: string | null
          origin_hub?: string | null
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipping_companies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_items: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          product_id: string
          quantity: number
          transfer_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          product_id: string
          quantity: number
          transfer_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          product_id?: string
          quantity?: number
          transfer_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_sti_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_sti_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_sti_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_sti_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["company_id", "product_id"]
          },
          {
            foreignKeyName: "fk_sti_company_transfer"
            columns: ["company_id", "transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "stock_transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "stock_transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_requests: {
        Row: {
          batch_id: string | null
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          product_id: string
          requested_quantity: number
          requester_branch_id: string
          review_notes: string | null
          reviewed_by: string | null
          source_branch_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          product_id: string
          requested_quantity: number
          requester_branch_id: string
          review_notes?: string | null
          reviewed_by?: string | null
          source_branch_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          batch_id?: string | null
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          product_id?: string
          requested_quantity?: number
          requester_branch_id?: string
          review_notes?: string | null
          reviewed_by?: string | null
          source_branch_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "stock_transfer_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "stock_transfer_requests_requester_branch_id_fkey"
            columns: ["requester_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_requests_source_branch_id_fkey"
            columns: ["source_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          company_id: string
          created_at: string
          created_by: string
          from_warehouse_id: string
          id: string
          idempotency_key: string | null
          notes: string | null
          reversed_at: string | null
          status: string
          to_warehouse_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by: string
          from_warehouse_id: string
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          reversed_at?: string | null
          status?: string
          to_warehouse_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string
          from_warehouse_id?: string
          id?: string
          idempotency_key?: string | null
          notes?: string | null
          reversed_at?: string | null
          status?: string
          to_warehouse_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_stock_transfers_company_from_wh"
            columns: ["company_id", "from_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_stock_transfers_company_to_wh"
            columns: ["company_id", "to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_transfers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_from_warehouse_id_fkey"
            columns: ["from_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_to_warehouse_id_fkey"
            columns: ["to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_internal_accounts: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          ai_tokens_monthly: number | null
          color: string | null
          created_at: string | null
          features: Json | null
          id: string
          is_active: boolean | null
          max_invoices_monthly: number | null
          max_products: number | null
          max_users: number | null
          name_ar: string
          name_en: string
          price_monthly: number | null
          price_yearly: number | null
          sort_order: number | null
        }
        ComputedFields: never
        Insert: {
          ai_tokens_monthly?: number | null
          color?: string | null
          created_at?: string | null
          features?: Json | null
          id?: string
          is_active?: boolean | null
          max_invoices_monthly?: number | null
          max_products?: number | null
          max_users?: number | null
          name_ar: string
          name_en: string
          price_monthly?: number | null
          price_yearly?: number | null
          sort_order?: number | null
        }
        Update: {
          ai_tokens_monthly?: number | null
          color?: string | null
          created_at?: string | null
          features?: Json | null
          id?: string
          is_active?: boolean | null
          max_invoices_monthly?: number | null
          max_products?: number | null
          max_users?: number | null
          name_ar?: string
          name_en?: string
          price_monthly?: number | null
          price_yearly?: number | null
          sort_order?: number | null
        }
        Relationships: []
      }
      super_admins: {
        Row: {
          created_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      supplier_price_history: {
        Row: {
          company_id: string
          created_at: string
          currency_code: string
          effective_date: string
          id: string
          notes: string | null
          product_id: string
          supplier_id: string
          unit_price: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          currency_code?: string
          effective_date: string
          id?: string
          notes?: string | null
          product_id: string
          supplier_id: string
          unit_price: number
          updated_at?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          currency_code?: string
          effective_date?: string
          id?: string
          notes?: string | null
          product_id?: string
          supplier_id?: string
          unit_price?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_price_history_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "supplier_price_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "supplier_price_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "supplier_price_history_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_price_history_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      supplier_ratings: {
        Row: {
          communication_rating: number | null
          company_id: string
          created_at: string
          delivery_rating: number | null
          id: string
          notes: string | null
          overall_rating: number | null
          price_rating: number | null
          quality_rating: number | null
          rated_by: string | null
          rating_date: string | null
          supplier_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          communication_rating?: number | null
          company_id: string
          created_at?: string
          delivery_rating?: number | null
          id?: string
          notes?: string | null
          overall_rating?: number | null
          price_rating?: number | null
          quality_rating?: number | null
          rated_by?: string | null
          rating_date?: string | null
          supplier_id: string
          updated_at?: string | null
        }
        Update: {
          communication_rating?: number | null
          company_id?: string
          created_at?: string
          delivery_rating?: number | null
          id?: string
          notes?: string | null
          overall_rating?: number | null
          price_rating?: number | null
          quality_rating?: number | null
          rated_by?: string | null
          rating_date?: string | null
          supplier_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_ratings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_ratings_rated_by_fkey"
            columns: ["rated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_ratings_rated_by_fkey"
            columns: ["rated_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_ratings_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_ratings_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_ratings_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
        ]
      }
      supported_currencies: {
        Row: {
          code: string
          exchange_operator: string
          is_base: boolean
          name_ar: string
          symbol: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          exchange_operator?: string
          is_base?: boolean
          name_ar: string
          symbol: string
          updated_at?: string
        }
        Update: {
          code?: string
          exchange_operator?: string
          is_base?: boolean
          name_ar?: string
          symbol?: string
          updated_at?: string
        }
        Relationships: []
      }
      suspended_orders: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          customer: Json | null
          id: string
          items: NonNullable<Json>
          suspended_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          customer?: Json | null
          id?: string
          items?: NonNullable<Json>
          suspended_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          customer?: Json | null
          id?: string
          items?: NonNullable<Json>
          suspended_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suspended_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suspended_orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_agent_heartbeat: {
        Row: {
          agent: string
          instance: string | null
          last_seen: string
          metrics: Json | null
          version: string | null
        }
        ComputedFields: never
        Insert: {
          agent: string
          instance?: string | null
          last_seen?: string
          metrics?: Json | null
          version?: string | null
        }
        Update: {
          agent?: string
          instance?: string | null
          last_seen?: string
          metrics?: Json | null
          version?: string | null
        }
        Relationships: []
      }
      sync_dead_letter: {
        Row: {
          attempts: number | null
          created_at: string
          entity: string
          entity_id: string
          id: number
          last_error: string | null
          outbox_id: string
          payload: Json | null
          resolved: boolean
          resolved_at: string | null
          resolved_by: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number | null
          created_at?: string
          entity: string
          entity_id: string
          id?: number
          last_error?: string | null
          outbox_id: string
          payload?: Json | null
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          attempts?: number | null
          created_at?: string
          entity?: string
          entity_id?: string
          id?: number
          last_error?: string | null
          outbox_id?: string
          payload?: Json | null
          resolved?: boolean
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: []
      }
      sync_doc_map: {
        Row: {
          created_at: string
          efa_doc_no: number | null
          efa_table: string | null
          efa_vtype: number | null
          entity: string
          entity_id: string
          id: number
          source_number: string | null
          target_db: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          efa_doc_no?: number | null
          efa_table?: string | null
          efa_vtype?: number | null
          entity: string
          entity_id: string
          id?: number
          source_number?: string | null
          target_db: string
        }
        Update: {
          created_at?: string
          efa_doc_no?: number | null
          efa_table?: string | null
          efa_vtype?: number | null
          entity?: string
          entity_id?: string
          id?: number
          source_number?: string | null
          target_db?: string
        }
        Relationships: []
      }
      sync_item_map: {
        Row: {
          confidence: number | null
          efa_code: string
          efa_measure: string | null
          efa_p_size: number | null
          product_id: string
          source: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          efa_code: string
          efa_measure?: string | null
          efa_p_size?: number | null
          product_id: string
          source?: string | null
          updated_at?: string
        }
        Update: {
          confidence?: number | null
          efa_code?: string
          efa_measure?: string | null
          efa_p_size?: number | null
          product_id?: string
          source?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sync_log: {
        Row: {
          created_at: string
          entity: string | null
          entity_id: string | null
          id: number
          message: string | null
          outbox_id: string | null
          state: string | null
          target_ref: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity?: string | null
          entity_id?: string | null
          id?: number
          message?: string | null
          outbox_id?: string | null
          state?: string | null
          target_ref?: string | null
        }
        Update: {
          created_at?: string
          entity?: string | null
          entity_id?: string | null
          id?: number
          message?: string | null
          outbox_id?: string | null
          state?: string | null
          target_ref?: string | null
        }
        Relationships: []
      }
      sync_outbox: {
        Row: {
          attempts: number
          branch_id: string | null
          changed_at: string | null
          claimed_at: string | null
          claimed_by: string | null
          correlation_id: string | null
          created_at: string
          efa_doc_no: number | null
          entity: string
          entity_id: string
          id: string
          last_error: string | null
          locked_at: string | null
          max_attempts: number
          next_retry_at: string | null
          operation: string
          payload: Json | null
          priority: number
          state: string
          target_db: string | null
          target_ref: string | null
          updated_at: string
          verification: Json | null
          verified: boolean
          verified_at: string | null
          written_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          branch_id?: string | null
          changed_at?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          correlation_id?: string | null
          created_at?: string
          efa_doc_no?: number | null
          entity: string
          entity_id: string
          id?: string
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_retry_at?: string | null
          operation?: string
          payload?: Json | null
          priority?: number
          state?: string
          target_db?: string | null
          target_ref?: string | null
          updated_at?: string
          verification?: Json | null
          verified?: boolean
          verified_at?: string | null
          written_at?: string | null
        }
        Update: {
          attempts?: number
          branch_id?: string | null
          changed_at?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          correlation_id?: string | null
          created_at?: string
          efa_doc_no?: number | null
          entity?: string
          entity_id?: string
          id?: string
          last_error?: string | null
          locked_at?: string | null
          max_attempts?: number
          next_retry_at?: string | null
          operation?: string
          payload?: Json | null
          priority?: number
          state?: string
          target_db?: string | null
          target_ref?: string | null
          updated_at?: string
          verification?: Json | null
          verified?: boolean
          verified_at?: string | null
          written_at?: string | null
        }
        Relationships: []
      }
      sync_party_map: {
        Row: {
          created_at: string
          efa_code: string
          efa_name: string | null
          kind: string
          party_id: string
          source: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          efa_code: string
          efa_name?: string | null
          kind?: string
          party_id: string
          source?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          efa_code?: string
          efa_name?: string | null
          kind?: string
          party_id?: string
          source?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sync_reconcile_log: {
        Row: {
          created_at: string
          details: Json | null
          diff_amount: number | null
          diff_count: number | null
          efa_amount: number | null
          efa_count: number | null
          entity: string
          id: number
          period_from: string
          period_to: string
          sb_amount: number | null
          sb_count: number | null
          status: string
          target_db: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: Json | null
          diff_amount?: number | null
          diff_count?: number | null
          efa_amount?: number | null
          efa_count?: number | null
          entity: string
          id?: number
          period_from: string
          period_to: string
          sb_amount?: number | null
          sb_count?: number | null
          status: string
          target_db: string
        }
        Update: {
          created_at?: string
          details?: Json | null
          diff_amount?: number | null
          diff_count?: number | null
          efa_amount?: number | null
          efa_count?: number | null
          entity?: string
          id?: number
          period_from?: string
          period_to?: string
          sb_amount?: number | null
          sb_count?: number | null
          status?: string
          target_db?: string
        }
        Relationships: []
      }
      sync_run_log: {
        Row: {
          action: string
          agent: string
          correlation_id: string | null
          created_at: string
          doc_no: number | null
          duration_ms: number | null
          event_id: string | null
          id: number
          message: string | null
          meta: Json | null
          outcome: string
        }
        ComputedFields: never
        Insert: {
          action: string
          agent: string
          correlation_id?: string | null
          created_at?: string
          doc_no?: number | null
          duration_ms?: number | null
          event_id?: string | null
          id?: number
          message?: string | null
          meta?: Json | null
          outcome: string
        }
        Update: {
          action?: string
          agent?: string
          correlation_id?: string | null
          created_at?: string
          doc_no?: number | null
          duration_ms?: number | null
          event_id?: string | null
          id?: number
          message?: string | null
          meta?: Json | null
          outcome?: string
        }
        Relationships: []
      }
      sync_warehouse_map: {
        Row: {
          branch_no: number
          efa_store_no: number
          efa_w_code: number
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          branch_no?: number
          efa_store_no: number
          efa_w_code?: number
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          branch_no?: number
          efa_store_no?: number
          efa_w_code?: number
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: []
      }
      sync_watermark: {
        Row: {
          entity: string
          last_no: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          entity: string
          last_no: number
          updated_at?: string
        }
        Update: {
          entity?: string
          last_no?: number
          updated_at?: string
        }
        Relationships: []
      }
      sys_activity_log: {
        Row: {
          action: string
          activity_version: number | null
          company_id: string
          correlation_id: string | null
          device_type: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          occurred_at: string
          request_id: string | null
          session_id: string | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          activity_version?: number | null
          company_id: string
          correlation_id?: string | null
          device_type?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          occurred_at?: string
          request_id?: string | null
          session_id?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          action?: string
          activity_version?: number | null
          company_id?: string
          correlation_id?: string | null
          device_type?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          occurred_at?: string
          request_id?: string | null
          session_id?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      sys_background_workers: {
        Row: {
          heartbeat_at: string
          started_at: string
          status: string
          supported_job_types: string[] | null
          version: string | null
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          heartbeat_at?: string
          started_at?: string
          status?: string
          supported_job_types?: string[] | null
          version?: string | null
          worker_id: string
        }
        Update: {
          heartbeat_at?: string
          started_at?: string
          status?: string
          supported_job_types?: string[] | null
          version?: string | null
          worker_id?: string
        }
        Relationships: []
      }
      sys_business_calendars: {
        Row: {
          calendar_id: string
          company_id: string
          holidays: string[] | null
          is_default: boolean | null
          name: string
          working_days: number[]
          working_hours_end: string
          working_hours_start: string
        }
        ComputedFields: never
        Insert: {
          calendar_id?: string
          company_id: string
          holidays?: string[] | null
          is_default?: boolean | null
          name: string
          working_days?: number[]
          working_hours_end?: string
          working_hours_start?: string
        }
        Update: {
          calendar_id?: string
          company_id?: string
          holidays?: string[] | null
          is_default?: boolean | null
          name?: string
          working_days?: number[]
          working_hours_end?: string
          working_hours_start?: string
        }
        Relationships: []
      }
      sys_config_registry: {
        Row: {
          category: string
          company_id: string
          description: string | null
          is_readonly: boolean | null
          is_secret: boolean | null
          key: string
          updated_at: string
          updated_by: string | null
          validation_rule: string | null
          value: NonNullable<Json>
          value_type: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          company_id: string
          description?: string | null
          is_readonly?: boolean | null
          is_secret?: boolean | null
          key: string
          updated_at?: string
          updated_by?: string | null
          validation_rule?: string | null
          value: NonNullable<Json>
          value_type?: string
        }
        Update: {
          category?: string
          company_id?: string
          description?: string | null
          is_readonly?: boolean | null
          is_secret?: boolean | null
          key?: string
          updated_at?: string
          updated_by?: string | null
          validation_rule?: string | null
          value?: NonNullable<Json>
          value_type?: string
        }
        Relationships: []
      }
      sys_dead_letter_queue: {
        Row: {
          attempt_count: number
          company_id: string
          correlation_id: string | null
          dead_letter_reason: string
          dlq_id: string
          first_attempt_at: string | null
          job_type: string
          last_attempt_at: string | null
          last_error: string | null
          moved_at: string
          original_job_id: string
          payload: NonNullable<Json>
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_count: number
          company_id: string
          correlation_id?: string | null
          dead_letter_reason: string
          dlq_id?: string
          first_attempt_at?: string | null
          job_type: string
          last_attempt_at?: string | null
          last_error?: string | null
          moved_at?: string
          original_job_id: string
          payload: NonNullable<Json>
          worker_id?: string | null
        }
        Update: {
          attempt_count?: number
          company_id?: string
          correlation_id?: string | null
          dead_letter_reason?: string
          dlq_id?: string
          first_attempt_at?: string | null
          job_type?: string
          last_attempt_at?: string | null
          last_error?: string | null
          moved_at?: string
          original_job_id?: string
          payload?: NonNullable<Json>
          worker_id?: string | null
        }
        Relationships: []
      }
      sys_domain_events: {
        Row: {
          actor_id: string | null
          actor_type: string | null
          aggregate_id: string
          aggregate_type: string
          causation_id: string | null
          company_id: string
          correlation_id: string | null
          error_message: string | null
          event_id: string
          event_type: string
          event_version: number
          occurred_at: string
          payload: NonNullable<Json>
          processed_at: string | null
          published_at: string | null
          schema_version: number
          status: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_type?: string | null
          aggregate_id: string
          aggregate_type: string
          causation_id?: string | null
          company_id: string
          correlation_id?: string | null
          error_message?: string | null
          event_id?: string
          event_type: string
          event_version?: number
          occurred_at?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          published_at?: string | null
          schema_version?: number
          status?: string
        }
        Update: {
          actor_id?: string | null
          actor_type?: string | null
          aggregate_id?: string
          aggregate_type?: string
          causation_id?: string | null
          company_id?: string
          correlation_id?: string | null
          error_message?: string | null
          event_id?: string
          event_type?: string
          event_version?: number
          occurred_at?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          published_at?: string | null
          schema_version?: number
          status?: string
        }
        Relationships: []
      }
      sys_error_codes: {
        Row: {
          category: string
          code: string
          created_at: string | null
          developer_message: string | null
          domain: string
          http_status: number | null
          is_active: boolean | null
          retryable: boolean | null
          severity: string
          user_message_ar: string | null
          user_message_en: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          code: string
          created_at?: string | null
          developer_message?: string | null
          domain: string
          http_status?: number | null
          is_active?: boolean | null
          retryable?: boolean | null
          severity: string
          user_message_ar?: string | null
          user_message_en?: string | null
        }
        Update: {
          category?: string
          code?: string
          created_at?: string | null
          developer_message?: string | null
          domain?: string
          http_status?: number | null
          is_active?: boolean | null
          retryable?: boolean | null
          severity?: string
          user_message_ar?: string | null
          user_message_en?: string | null
        }
        Relationships: []
      }
      sys_feature_flags: {
        Row: {
          company_id: string
          effective_from: string | null
          effective_to: string | null
          flag_name: string
          is_enabled: boolean
          rollout_percentage: number | null
          target_companies: string[] | null
          target_roles: string[] | null
          target_users: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          effective_from?: string | null
          effective_to?: string | null
          flag_name: string
          is_enabled?: boolean
          rollout_percentage?: number | null
          target_companies?: string[] | null
          target_roles?: string[] | null
          target_users?: string[] | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          effective_from?: string | null
          effective_to?: string | null
          flag_name?: string
          is_enabled?: boolean
          rollout_percentage?: number | null
          target_companies?: string[] | null
          target_roles?: string[] | null
          target_users?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      sys_job_archive: {
        Row: {
          archive_id: string
          archived_at: string
          attempt_count: number | null
          company_id: string
          correlation_id: string | null
          execution_time_ms: number | null
          job_type: string
          original_job_id: string
          payload: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          archive_id?: string
          archived_at?: string
          attempt_count?: number | null
          company_id: string
          correlation_id?: string | null
          execution_time_ms?: number | null
          job_type: string
          original_job_id: string
          payload?: Json | null
          status: string
        }
        Update: {
          archive_id?: string
          archived_at?: string
          attempt_count?: number | null
          company_id?: string
          correlation_id?: string | null
          execution_time_ms?: number | null
          job_type?: string
          original_job_id?: string
          payload?: Json | null
          status?: string
        }
        Relationships: []
      }
      sys_job_queue: {
        Row: {
          attempt_count: number
          company_id: string
          correlation_id: string | null
          created_at: string
          expires_at: string | null
          heartbeat_at: string | null
          job_id: string
          job_type: string
          last_error: string | null
          locked_at: string | null
          logical_priority: string
          numeric_priority: number
          payload: NonNullable<Json>
          run_after: string
          status: string
          updated_at: string
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          company_id: string
          correlation_id?: string | null
          created_at?: string
          expires_at?: string | null
          heartbeat_at?: string | null
          job_id?: string
          job_type: string
          last_error?: string | null
          locked_at?: string | null
          logical_priority?: string
          numeric_priority?: number
          payload?: NonNullable<Json>
          run_after?: string
          status?: string
          updated_at?: string
          worker_id?: string | null
        }
        Update: {
          attempt_count?: number
          company_id?: string
          correlation_id?: string | null
          created_at?: string
          expires_at?: string | null
          heartbeat_at?: string | null
          job_id?: string
          job_type?: string
          last_error?: string | null
          locked_at?: string | null
          logical_priority?: string
          numeric_priority?: number
          payload?: NonNullable<Json>
          run_after?: string
          status?: string
          updated_at?: string
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sys_job_queue_job_type_fkey"
            columns: ["job_type"]
            isOneToOne: false
            referencedRelation: "sys_job_types"
            referencedColumns: ["job_type"]
          },
          {
            foreignKeyName: "sys_job_queue_worker_id_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "sys_background_workers"
            referencedColumns: ["worker_id"]
          },
        ]
      }
      sys_job_types: {
        Row: {
          created_at: string
          is_enabled: boolean
          job_type: string
          logical_priority: string
          max_attempts: number
          max_concurrency: number | null
          numeric_priority: number
          retry_strategy: string
          timeout_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_enabled?: boolean
          job_type: string
          logical_priority?: string
          max_attempts?: number
          max_concurrency?: number | null
          numeric_priority?: number
          retry_strategy?: string
          timeout_seconds?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          is_enabled?: boolean
          job_type?: string
          logical_priority?: string
          max_attempts?: number
          max_concurrency?: number | null
          numeric_priority?: number
          retry_strategy?: string
          timeout_seconds?: number
          updated_at?: string
        }
        Relationships: []
      }
      sys_notification_queue: {
        Row: {
          channel: string
          company_id: string
          created_at: string
          last_error: string | null
          notification_id: string
          notification_type: string
          payload: NonNullable<Json>
          priority: number
          provider: string | null
          provider_message_id: string | null
          read_at: string | null
          recipient: string
          retry_count: number
          scheduled_at: string
          sent_at: string | null
          status: string
          template_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          company_id: string
          created_at?: string
          last_error?: string | null
          notification_id?: string
          notification_type?: string
          payload?: NonNullable<Json>
          priority?: number
          provider?: string | null
          provider_message_id?: string | null
          read_at?: string | null
          recipient: string
          retry_count?: number
          scheduled_at?: string
          sent_at?: string | null
          status?: string
          template_id?: string | null
        }
        Update: {
          channel?: string
          company_id?: string
          created_at?: string
          last_error?: string | null
          notification_id?: string
          notification_type?: string
          payload?: NonNullable<Json>
          priority?: number
          provider?: string | null
          provider_message_id?: string | null
          read_at?: string | null
          recipient?: string
          retry_count?: number
          scheduled_at?: string
          sent_at?: string | null
          status?: string
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sys_notification_queue_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "sys_notification_templates"
            referencedColumns: ["template_id"]
          },
        ]
      }
      sys_notification_templates: {
        Row: {
          channel: string
          content: string
          created_at: string
          language: string
          name: string
          template_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          channel: string
          content: string
          created_at?: string
          language?: string
          name: string
          template_id?: string
          version?: number
        }
        Update: {
          channel?: string
          content?: string
          created_at?: string
          language?: string
          name?: string
          template_id?: string
          version?: number
        }
        Relationships: []
      }
      sys_workflow_actions: {
        Row: {
          action_id: string
          action_type: string
          created_at: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action_id?: string
          action_type: string
          created_at?: string
          payload: NonNullable<Json>
        }
        Update: {
          action_id?: string
          action_type?: string
          created_at?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      sys_workflow_conditions: {
        Row: {
          condition_id: string
          created_at: string
          rule_payload: NonNullable<Json>
          rule_type: string
          transition_id: string
        }
        ComputedFields: never
        Insert: {
          condition_id?: string
          created_at?: string
          rule_payload: NonNullable<Json>
          rule_type: string
          transition_id: string
        }
        Update: {
          condition_id?: string
          created_at?: string
          rule_payload?: NonNullable<Json>
          rule_type?: string
          transition_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sys_workflow_conditions_transition_id_fkey"
            columns: ["transition_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_transitions"
            referencedColumns: ["transition_id"]
          },
        ]
      }
      sys_workflow_definitions: {
        Row: {
          calendar_id: string | null
          company_id: string
          created_at: string
          domain: string
          effective_from: string
          effective_to: string | null
          is_active: boolean
          name: string
          template_id: string | null
          updated_at: string
          workflow_id: string
          workflow_version: number
        }
        ComputedFields: never
        Insert: {
          calendar_id?: string | null
          company_id: string
          created_at?: string
          domain: string
          effective_from?: string
          effective_to?: string | null
          is_active?: boolean
          name: string
          template_id?: string | null
          updated_at?: string
          workflow_id?: string
          workflow_version?: number
        }
        Update: {
          calendar_id?: string | null
          company_id?: string
          created_at?: string
          domain?: string
          effective_from?: string
          effective_to?: string | null
          is_active?: boolean
          name?: string
          template_id?: string | null
          updated_at?: string
          workflow_id?: string
          workflow_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "sys_workflow_definitions_calendar_id_fkey"
            columns: ["calendar_id"]
            isOneToOne: false
            referencedRelation: "sys_business_calendars"
            referencedColumns: ["calendar_id"]
          },
          {
            foreignKeyName: "sys_workflow_definitions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_templates"
            referencedColumns: ["template_id"]
          },
        ]
      }
      sys_workflow_history: {
        Row: {
          actor_id: string | null
          actor_type: string | null
          correlation_id: string | null
          duration_in_state_seconds: number | null
          from_state_id: string | null
          history_id: string
          instance_id: string
          occurred_at: string
          reason: string | null
          to_state_id: string | null
          transition_id: string | null
          transition_type: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_type?: string | null
          correlation_id?: string | null
          duration_in_state_seconds?: number | null
          from_state_id?: string | null
          history_id?: string
          instance_id: string
          occurred_at?: string
          reason?: string | null
          to_state_id?: string | null
          transition_id?: string | null
          transition_type?: string | null
        }
        Update: {
          actor_id?: string | null
          actor_type?: string | null
          correlation_id?: string | null
          duration_in_state_seconds?: number | null
          from_state_id?: string | null
          history_id?: string
          instance_id?: string
          occurred_at?: string
          reason?: string | null
          to_state_id?: string | null
          transition_id?: string | null
          transition_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sys_workflow_history_from_state_id_fkey"
            columns: ["from_state_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_states"
            referencedColumns: ["state_id"]
          },
          {
            foreignKeyName: "sys_workflow_history_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_instances"
            referencedColumns: ["instance_id"]
          },
          {
            foreignKeyName: "sys_workflow_history_to_state_id_fkey"
            columns: ["to_state_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_states"
            referencedColumns: ["state_id"]
          },
          {
            foreignKeyName: "sys_workflow_history_transition_id_fkey"
            columns: ["transition_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_transitions"
            referencedColumns: ["transition_id"]
          },
        ]
      }
      sys_workflow_instances: {
        Row: {
          aggregate_id: string
          aggregate_type: string
          breached_at: string | null
          company_id: string
          context_data: NonNullable<Json>
          created_at: string
          current_state_id: string
          due_at: string | null
          instance_id: string
          parent_instance_id: string | null
          started_by: string | null
          status: string
          updated_at: string
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          aggregate_id: string
          aggregate_type: string
          breached_at?: string | null
          company_id: string
          context_data?: NonNullable<Json>
          created_at?: string
          current_state_id: string
          due_at?: string | null
          instance_id?: string
          parent_instance_id?: string | null
          started_by?: string | null
          status?: string
          updated_at?: string
          workflow_id: string
        }
        Update: {
          aggregate_id?: string
          aggregate_type?: string
          breached_at?: string | null
          company_id?: string
          context_data?: NonNullable<Json>
          created_at?: string
          current_state_id?: string
          due_at?: string | null
          instance_id?: string
          parent_instance_id?: string | null
          started_by?: string | null
          status?: string
          updated_at?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sys_workflow_instances_current_state_id_fkey"
            columns: ["current_state_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_states"
            referencedColumns: ["state_id"]
          },
          {
            foreignKeyName: "sys_workflow_instances_parent_instance_id_fkey"
            columns: ["parent_instance_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_instances"
            referencedColumns: ["instance_id"]
          },
          {
            foreignKeyName: "sys_workflow_instances_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_definitions"
            referencedColumns: ["workflow_id"]
          },
        ]
      }
      sys_workflow_states: {
        Row: {
          compensation_action_id: string | null
          created_at: string
          escalation_action_id: string | null
          name: string
          sla_minutes: number | null
          state_id: string
          state_type: string
          sub_workflow_id: string | null
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          compensation_action_id?: string | null
          created_at?: string
          escalation_action_id?: string | null
          name: string
          sla_minutes?: number | null
          state_id?: string
          state_type?: string
          sub_workflow_id?: string | null
          workflow_id: string
        }
        Update: {
          compensation_action_id?: string | null
          created_at?: string
          escalation_action_id?: string | null
          name?: string
          sla_minutes?: number | null
          state_id?: string
          state_type?: string
          sub_workflow_id?: string | null
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sys_workflow_states_sub_workflow_id_fkey"
            columns: ["sub_workflow_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_definitions"
            referencedColumns: ["workflow_id"]
          },
          {
            foreignKeyName: "sys_workflow_states_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_definitions"
            referencedColumns: ["workflow_id"]
          },
        ]
      }
      sys_workflow_templates: {
        Row: {
          description: string | null
          domain: string
          name: string
          structure: NonNullable<Json>
          template_id: string
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          domain: string
          name: string
          structure: NonNullable<Json>
          template_id?: string
        }
        Update: {
          description?: string | null
          domain?: string
          name?: string
          structure?: NonNullable<Json>
          template_id?: string
        }
        Relationships: []
      }
      sys_workflow_transitions: {
        Row: {
          created_at: string
          from_state_id: string
          name: string
          to_state_id: string
          transition_id: string
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_state_id: string
          name: string
          to_state_id: string
          transition_id?: string
          workflow_id: string
        }
        Update: {
          created_at?: string
          from_state_id?: string
          name?: string
          to_state_id?: string
          transition_id?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sys_workflow_transitions_from_state_id_fkey"
            columns: ["from_state_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_states"
            referencedColumns: ["state_id"]
          },
          {
            foreignKeyName: "sys_workflow_transitions_to_state_id_fkey"
            columns: ["to_state_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_states"
            referencedColumns: ["state_id"]
          },
          {
            foreignKeyName: "sys_workflow_transitions_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "sys_workflow_definitions"
            referencedColumns: ["workflow_id"]
          },
        ]
      }
      system_backup_runs: {
        Row: {
          branch_id: string | null
          company_id: string
          completed_at: string | null
          compressed_bytes: number | null
          created_by: string | null
          destination: string
          drive_file_id: string | null
          drive_web_link: string | null
          error_message: string | null
          file_name: string | null
          id: string
          local_path: string | null
          sha256: string | null
          started_at: string
          status: string
          total_rows: number | null
          trigger_type: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          completed_at?: string | null
          compressed_bytes?: number | null
          created_by?: string | null
          destination: string
          drive_file_id?: string | null
          drive_web_link?: string | null
          error_message?: string | null
          file_name?: string | null
          id?: string
          local_path?: string | null
          sha256?: string | null
          started_at?: string
          status: string
          total_rows?: number | null
          trigger_type: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          completed_at?: string | null
          compressed_bytes?: number | null
          created_by?: string | null
          destination?: string
          drive_file_id?: string | null
          drive_web_link?: string | null
          error_message?: string | null
          file_name?: string | null
          id?: string
          local_path?: string | null
          sha256?: string | null
          started_at?: string
          status?: string
          total_rows?: number | null
          trigger_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "system_backup_runs_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "system_backup_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      system_broadcasts: {
        Row: {
          created_at: string | null
          created_by: string | null
          expires_at: string | null
          id: string
          is_active: boolean | null
          message_ar: string
          target: string | null
          target_companies: Json | null
          title_ar: string
          type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          message_ar: string
          target?: string | null
          target_companies?: Json | null
          title_ar: string
          type?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          message_ar?: string
          target?: string | null
          target_companies?: Json | null
          title_ar?: string
          type?: string | null
        }
        Relationships: []
      }
      system_platform_configs: {
        Row: {
          key: string
          updated_at: string | null
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string | null
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string | null
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      tax_rates: {
        Row: {
          company_id: string
          created_at: string
          deleted_at: string | null
          id: string
          is_active: boolean | null
          is_default: boolean | null
          name_ar: string
          name_en: string | null
          percentage: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_active?: boolean | null
          is_default?: boolean | null
          name_ar: string
          name_en?: string | null
          percentage: number
          updated_at?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_active?: boolean | null
          is_default?: boolean | null
          name_ar?: string
          name_en?: string | null
          percentage?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_rates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_company_roles: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          id: string
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ucr_branch_same_company_fkey"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "user_company_roles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_company_roles_user_id_profiles_fk"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_company_roles_user_id_profiles_fk"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_permissions: {
        Row: {
          company_id: string
          created_at: string | null
          id: string
          is_granted: boolean
          permission: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string | null
          id?: string
          is_granted?: boolean
          permission: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string | null
          id?: string
          is_granted?: boolean
          permission?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_permissions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      vault_staging_keys: {
        Row: {
          created_at: string | null
          decoy_data: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Update: {
          created_at?: string | null
          decoy_data?: string | null
          id?: number
        }
        Relationships: []
      }
      vehicle_products: {
        Row: {
          company_id: string
          created_at: string | null
          created_by: string | null
          fitment_status: string
          id: string
          product_id: string
          source: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string | null
          created_by?: string | null
          fitment_status?: string
          id?: string
          product_id: string
          source?: string
          vehicle_id: string
        }
        Update: {
          company_id?: string
          created_at?: string | null
          created_by?: string | null
          fitment_status?: string
          id?: string
          product_id?: string
          source?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_summary"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "vehicle_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "vehicle_products_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          body_type: string | null
          created_at: string
          deleted_at: string | null
          drive_type: string | null
          engine: string | null
          fuel_type: string | null
          id: string
          make: string
          model: string
          region: string | null
          submodel: string | null
          transmission: string | null
          updated_at: string
          vin_prefix: string | null
          year_end: number
          year_start: number
        }
        ComputedFields: never
        Insert: {
          body_type?: string | null
          created_at?: string
          deleted_at?: string | null
          drive_type?: string | null
          engine?: string | null
          fuel_type?: string | null
          id?: string
          make: string
          model: string
          region?: string | null
          submodel?: string | null
          transmission?: string | null
          updated_at?: string
          vin_prefix?: string | null
          year_end: number
          year_start: number
        }
        Update: {
          body_type?: string | null
          created_at?: string
          deleted_at?: string | null
          drive_type?: string | null
          engine?: string | null
          fuel_type?: string | null
          id?: string
          make?: string
          model?: string
          region?: string | null
          submodel?: string | null
          transmission?: string | null
          updated_at?: string
          vin_prefix?: string | null
          year_end?: number
          year_start?: number
        }
        Relationships: []
      }
      vin_analyses: {
        Row: {
          company_id: string
          created_at: string | null
          created_by: string | null
          decoded: Json | null
          id: string
          source: string
          updated_at: string | null
          vehicle_id: string | null
          vin: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string | null
          created_by?: string | null
          decoded?: Json | null
          id?: string
          source?: string
          updated_at?: string | null
          vehicle_id?: string | null
          vin: string
        }
        Update: {
          company_id?: string
          created_at?: string | null
          created_by?: string | null
          decoded?: Json | null
          id?: string
          source?: string
          updated_at?: string | null
          vehicle_id?: string | null
          vin?: string
        }
        Relationships: [
          {
            foreignKeyName: "vin_analyses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vin_analyses_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      accounting_watchdog_runs: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          duration_ms: number
          findings: Json
          findings_count: number
          id: string
          status: string
          summary: Json
          trigger_source: string
        }
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          duration_ms?: number
          findings?: Json
          findings_count?: number
          id?: string
          status?: string
          summary?: Json
          trigger_source?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          duration_ms?: number
          findings?: Json
          findings_count?: number
          id?: string
          status?: string
          summary?: Json
          trigger_source?: string
        }
        Relationships: []
      }
      approval_requests: {
        Row: {
          amount: number | null
          branch_id: string | null
          company_id: string
          created_at: string
          currency_code: string | null
          decided_at: string | null
          decided_by: string | null
          decision_notes: string | null
          entity_id: string | null
          entity_type: string
          id: string
          payload: Json
          reason: string | null
          requested_by: string
          rule_code: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          amount?: number | null
          branch_id?: string | null
          company_id: string
          created_at?: string
          currency_code?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_notes?: string | null
          entity_id?: string | null
          entity_type: string
          id?: string
          payload?: Json
          reason?: string | null
          requested_by: string
          rule_code: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          branch_id?: string | null
          company_id?: string
          created_at?: string
          currency_code?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision_notes?: string | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          payload?: Json
          reason?: string | null
          requested_by?: string
          rule_code?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      approval_rules: {
        Row: {
          company_id: string
          created_at: string
          id: string
          is_enabled: boolean
          label_ar: string
          required_roles: string[]
          rule_code: string
          threshold_amount: number | null
          threshold_percent: number | null
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          is_enabled?: boolean
          label_ar: string
          required_roles?: string[]
          rule_code: string
          threshold_amount?: number | null
          threshold_percent?: number | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          is_enabled?: boolean
          label_ar?: string
          required_roles?: string[]
          rule_code?: string
          threshold_amount?: number | null
          threshold_percent?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      cashier_shift_counts: {
        Row: {
          company_id: string
          counted_cash: number | null
          created_at: string
          currency_code: string
          expected_cash: number
          id: string
          opening_float: number
          shift_id: string
          variance: number
        }
        Insert: {
          company_id: string
          counted_cash?: number | null
          created_at?: string
          currency_code: string
          expected_cash?: number
          id?: string
          opening_float?: number
          shift_id: string
          variance?: number
        }
        Update: {
          company_id?: string
          counted_cash?: number | null
          created_at?: string
          currency_code?: string
          expected_cash?: number
          id?: string
          opening_float?: number
          shift_id?: string
          variance?: number
        }
        Relationships: []
      }
      cashier_shifts: {
        Row: {
          branch_id: string
          cashier_id: string
          closed_at: string | null
          closing_notes: string | null
          company_id: string
          created_at: string
          id: string
          opened_at: string
          opening_notes: string | null
          shift_number: string
          status: string
          total_expenses_count: number
          total_receipts_count: number
          total_sales_count: number
          updated_at: string
        }
        Insert: {
          branch_id: string
          cashier_id: string
          closed_at?: string | null
          closing_notes?: string | null
          company_id: string
          created_at?: string
          id?: string
          opened_at?: string
          opening_notes?: string | null
          shift_number: string
          status?: string
          total_expenses_count?: number
          total_receipts_count?: number
          total_sales_count?: number
          updated_at?: string
        }
        Update: {
          branch_id?: string
          cashier_id?: string
          closed_at?: string | null
          closing_notes?: string | null
          company_id?: string
          created_at?: string
          id?: string
          opened_at?: string
          opening_notes?: string | null
          shift_number?: string
          status?: string
          total_expenses_count?: number
          total_receipts_count?: number
          total_sales_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      warehouses: {
        Row: {
          branch_id: string | null
          company_id: string
          created_at: string
          deleted_at: string | null
          id: string
          is_primary: boolean
          location: string | null
          name_ar: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          company_id: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_primary?: boolean
          location?: string | null
          name_ar: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_primary?: boolean
          location?: string | null
          name_ar?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_warehouses_company_branch"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "warehouses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      account_balances: {
        Row: {
          account_id: string | null
          balance: number | null
          company_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fk_journal_entry_lines_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entry_lines_account_id_fkey"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "journal_entry_lines_account_id_fkey"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      active_accounts: {
        Row: {
          account_type: string | null
          balance: number | null
          code: string | null
          company_id: string | null
          created_at: string | null
          currency_code: string | null
          deleted_at: string | null
          id: string | null
          is_active: boolean | null
          is_system: boolean | null
          level: number | null
          name_ar: string | null
          name_en: string | null
          parent_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      active_expenses: {
        Row: {
          amount: number | null
          category_id: string | null
          company_id: string | null
          created_at: string | null
          created_by: string | null
          currency_code: string | null
          deleted_at: string | null
          description: string | null
          exchange_rate: number | null
          expense_date: string | null
          frequency: string | null
          id: string | null
          is_recurring: boolean | null
          payment_method: string | null
          recurring_end_date: string | null
          status: string | null
          updated_at: string | null
          voucher_number: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          category_id?: string | null
          company_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          description?: string | null
          exchange_rate?: number | null
          expense_date?: string | null
          frequency?: string | null
          id?: string | null
          is_recurring?: boolean | null
          payment_method?: string | null
          recurring_end_date?: string | null
          status?: string | null
          updated_at?: string | null
          voucher_number?: string | null
        }
        Update: {
          amount?: number | null
          category_id?: string | null
          company_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          description?: string | null
          exchange_rate?: number | null
          expense_date?: string | null
          frequency?: string | null
          id?: string | null
          is_recurring?: boolean | null
          payment_method?: string | null
          recurring_end_date?: string | null
          status?: string | null
          updated_at?: string | null
          voucher_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "fk_expenses_company_category"
            columns: ["company_id", "category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      active_invoices: {
        Row: {
          company_id: string | null
          created_at: string | null
          created_by: string | null
          currency_code: string | null
          deleted_at: string | null
          discount_amount: number | null
          due_date: string | null
          exchange_rate: number | null
          fiscal_year_id: string | null
          id: string | null
          invoice_number: string | null
          issue_date: string | null
          notes: string | null
          paid_amount: number | null
          party_id: string | null
          payment_method: string | null
          reference_invoice_id: string | null
          return_reason: string | null
          status: string | null
          subtotal: number | null
          tax_amount: number | null
          total_amount: number | null
          type: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          discount_amount?: number | null
          due_date?: string | null
          exchange_rate?: number | null
          fiscal_year_id?: string | null
          id?: string | null
          invoice_number?: string | null
          issue_date?: string | null
          notes?: string | null
          paid_amount?: number | null
          party_id?: string | null
          payment_method?: string | null
          reference_invoice_id?: string | null
          return_reason?: string | null
          status?: string | null
          subtotal?: number | null
          tax_amount?: number | null
          total_amount?: number | null
          type?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          discount_amount?: number | null
          due_date?: string | null
          exchange_rate?: number | null
          fiscal_year_id?: string | null
          id?: string | null
          invoice_number?: string | null
          issue_date?: string | null
          notes?: string | null
          paid_amount?: number | null
          party_id?: string | null
          payment_method?: string | null
          reference_invoice_id?: string | null
          return_reason?: string | null
          status?: string | null
          subtotal?: number | null
          tax_amount?: number | null
          total_amount?: number | null
          type?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_invoices_company_reference"
            columns: ["company_id", "reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoices_company_reference"
            columns: ["company_id", "reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_invoices_fiscal_year"
            columns: ["fiscal_year_id"]
            isOneToOne: false
            referencedRelation: "fiscal_years"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "invoices_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["party_id"]
          },
          {
            foreignKeyName: "invoices_reference_invoice_id_fkey"
            columns: ["reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "active_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_reference_invoice_id_fkey"
            columns: ["reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_reference_invoice_id_fkey"
            columns: ["reference_invoice_id"]
            isOneToOne: false
            referencedRelation: "v_invoice_currency_audit"
            referencedColumns: ["id"]
          },
        ]
      }
      active_journal_entries: {
        Row: {
          company_id: string | null
          created_at: string | null
          created_by: string | null
          deleted_at: string | null
          description: string | null
          entry_date: string | null
          entry_number: number | null
          id: string | null
          reference_id: string | null
          reference_type: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string | null
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          entry_date?: string | null
          entry_number?: number | null
          id?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string | null
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          entry_date?: string | null
          entry_number?: number | null
          id?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_created_by_profile_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_created_by_profile_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      active_parties: {
        Row: {
          address: string | null
          avg_rating: number | null
          birth_date: string | null
          category_id: string | null
          commercial_registration: string | null
          company_id: string | null
          created_at: string | null
          credit_limit: number | null
          customer_since: string | null
          customer_type: string | null
          deleted_at: string | null
          delivery_lead_days: number | null
          email: string | null
          id: string | null
          is_active_supplier: boolean | null
          last_contact_date: string | null
          last_invoice_date: string | null
          last_purchase_date: string | null
          lead_source: string | null
          loyalty_points: number | null
          min_order_amount: number | null
          name: string | null
          payment_terms_days: number | null
          phone: string | null
          preferred_contact_method: string | null
          satisfaction_score: number | null
          search_vector: unknown
          status: string | null
          supplier_type: string | null
          tax_number: string | null
          total_invoices_count: number | null
          total_orders_count: number | null
          total_paid_amount: number | null
          total_purchases_amount: number | null
          type: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          avg_rating?: number | null
          birth_date?: string | null
          category_id?: string | null
          commercial_registration?: string | null
          company_id?: string | null
          created_at?: string | null
          credit_limit?: number | null
          customer_since?: string | null
          customer_type?: string | null
          deleted_at?: string | null
          delivery_lead_days?: number | null
          email?: string | null
          id?: string | null
          is_active_supplier?: boolean | null
          last_contact_date?: string | null
          last_invoice_date?: string | null
          last_purchase_date?: string | null
          lead_source?: string | null
          loyalty_points?: number | null
          min_order_amount?: number | null
          name?: string | null
          payment_terms_days?: number | null
          phone?: string | null
          preferred_contact_method?: string | null
          satisfaction_score?: number | null
          search_vector?: unknown
          status?: string | null
          supplier_type?: string | null
          tax_number?: string | null
          total_invoices_count?: number | null
          total_orders_count?: number | null
          total_paid_amount?: number | null
          total_purchases_amount?: number | null
          type?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          avg_rating?: number | null
          birth_date?: string | null
          category_id?: string | null
          commercial_registration?: string | null
          company_id?: string | null
          created_at?: string | null
          credit_limit?: number | null
          customer_since?: string | null
          customer_type?: string | null
          deleted_at?: string | null
          delivery_lead_days?: number | null
          email?: string | null
          id?: string | null
          is_active_supplier?: boolean | null
          last_contact_date?: string | null
          last_invoice_date?: string | null
          last_purchase_date?: string | null
          lead_source?: string | null
          loyalty_points?: number | null
          min_order_amount?: number | null
          name?: string | null
          payment_terms_days?: number | null
          phone?: string | null
          preferred_contact_method?: string | null
          satisfaction_score?: number | null
          search_vector?: unknown
          status?: string | null
          supplier_type?: string | null
          tax_number?: string | null
          total_invoices_count?: number | null
          total_orders_count?: number | null
          total_paid_amount?: number | null
          total_purchases_amount?: number | null
          type?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "parties_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "party_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parties_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      active_payments: {
        Row: {
          account_id: string | null
          amount: number | null
          company_id: string | null
          created_at: string | null
          created_by: string | null
          currency_code: string | null
          deleted_at: string | null
          exchange_rate: number | null
          id: string | null
          notes: string | null
          party_id: string | null
          payment_date: string | null
          payment_method: string | null
          payment_number: string | null
          reference_id: string | null
          reference_type: string | null
          status: string | null
          type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount?: number | null
          company_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          exchange_rate?: number | null
          id?: string | null
          notes?: string | null
          party_id?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_number?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: string | null
          type?: string | null
          updated_at?: string | null
        }
        Update: {
          account_id?: string | null
          amount?: number | null
          company_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_code?: string | null
          deleted_at?: string | null
          exchange_rate?: number | null
          id?: string | null
          notes?: string | null
          party_id?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_number?: string | null
          reference_id?: string | null
          reference_type?: string | null
          status?: string | null
          type?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_payments_company_account"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_account"
            columns: ["company_id", "account_id"]
            isOneToOne: false
            referencedRelation: "active_accounts"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "active_parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_payments_company_party"
            columns: ["company_id", "party_id"]
            isOneToOne: false
            referencedRelation: "party_balances"
            referencedColumns: ["company_id", "party_id"]
          },
          {
            foreignKeyName: "payments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      active_products: {
        Row: {
          alternative_numbers: string | null
          barcode: string | null
          brand: string | null
          category_id: string | null
          company_id: string | null
          core_charge_amount: number | null
          cost_price: number | null
          created_at: string | null
          deleted_at: string | null
          description: string | null
          has_core_charge: boolean | null
          id: string | null
          image_url: string | null
          is_kit: boolean | null
          location: string | null
          min_stock_level: number | null
          name_ar: string | null
          part_number: string | null
          purchase_price: number | null
          sale_price: number | null
          size: string | null
          sku: string | null
          specifications: string | null
          status: string | null
          unit: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          alternative_numbers?: string | null
          barcode?: string | null
          brand?: string | null
          category_id?: string | null
          company_id?: string | null
          core_charge_amount?: number | null
          cost_price?: number | null
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          has_core_charge?: boolean | null
          id?: string | null
          image_url?: string | null
          is_kit?: boolean | null
          location?: string | null
          min_stock_level?: number | null
          name_ar?: string | null
          part_number?: string | null
          purchase_price?: number | null
          sale_price?: number | null
          size?: string | null
          sku?: string | null
          specifications?: string | null
          status?: string | null
          unit?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          alternative_numbers?: string | null
          barcode?: string | null
          brand?: string | null
          category_id?: string | null
          company_id?: string | null
          core_charge_amount?: number | null
          cost_price?: number | null
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          has_core_charge?: boolean | null
          id?: string | null
          image_url?: string | null
          is_kit?: boolean | null
          location?: string | null
          min_stock_level?: number | null
          name_ar?: string | null
          part_number?: string | null
          purchase_price?: number | null
          sale_price?: number | null
          size?: string | null
          sku?: string | null
          specifications?: string | null
          status?: string | null
          unit?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      low_stock_alert: {
        Row: {
          brand: string | null
          category_id: string | null
          category_name: string | null
          company_id: string | null
          current_quantity: number | null
          min_stock_level: number | null
          part_number: string | null
          product_id: string | null
          product_name: string | null
          purchase_price: number | null
          shortage: number | null
          sku: string | null
          status: string | null
          warehouse_id: string | null
          warehouse_name: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fk_product_stock_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_product_stock_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "active_products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_product_stock_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "fk_product_stock_company_product"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "vw_inventory_valuation"
            referencedColumns: ["company_id", "product_id"]
          },
          {
            foreignKeyName: "fk_product_stock_company_warehouse"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      party_balances: {
        Row: {
          balance: number | null
          company_id: string | null
          party_id: string | null
          type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "parties_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      party_balances_by_currency: {
        Row: {
          balance: number | null
          company_id: string | null
          currency_code: string | null
          last_activity_date: string | null
          party_id: string | null
          transaction_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      user_profiles: {
        Row: {
          avatar_url: string | null
          branch_id: string | null
          company_id: string | null
          created_at: string | null
          full_name: string | null
          id: string | null
          role: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "ucr_branch_same_company_fkey"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "user_company_roles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      v_api_v1_missing_tenant_guard: {
        Row: {
          args: string | null
          function_name: unknown
          schema: unknown
        }
        ComputedFields: never
        Relationships: []
      }
      v_csp_violations_recent: {
        Row: {
          blocked_uri: string | null
          hour_bucket: string | null
          report_count: number | null
          source_files: string[] | null
          violated_directive: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_functions_public_execute: {
        Row: {
          args: string | null
          function_name: unknown
          oid: unknown
          schema: unknown
        }
        ComputedFields: never
        Relationships: []
      }
      v_invoice_currency_audit: {
        Row: {
          audit_flag: string | null
          base_amount_sar: number | null
          currency_code: string | null
          derived_document_amount: number | null
          document_amount: number | null
          exchange_rate: number | null
          id: string | null
          invoice_number: string | null
          issue_date: string | null
          type: string | null
        }
        ComputedFields: never
        Insert: {
          audit_flag?: never
          base_amount_sar?: number | null
          currency_code?: string | null
          derived_document_amount?: never
          document_amount?: number | null
          exchange_rate?: number | null
          id?: string | null
          invoice_number?: string | null
          issue_date?: string | null
          type?: string | null
        }
        Update: {
          audit_flag?: never
          base_amount_sar?: number | null
          currency_code?: string | null
          derived_document_amount?: never
          document_amount?: number | null
          exchange_rate?: number | null
          id?: string | null
          invoice_number?: string | null
          issue_date?: string | null
          type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_currency_code_fkey"
            columns: ["currency_code"]
            isOneToOne: false
            referencedRelation: "supported_currencies"
            referencedColumns: ["code"]
          },
        ]
      }
      v_rpcs_missing_audit: {
        Row: {
          args: string | null
          function_name: unknown
          schema: unknown
        }
        ComputedFields: never
        Relationships: []
      }
      v_security_alerts_unresolved: {
        Row: {
          alert_type: string | null
          company_id: string | null
          details: Json | null
          detected_at: string | null
          id: number | null
          severity: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          alert_type?: string | null
          company_id?: string | null
          details?: Json | null
          detected_at?: string | null
          id?: number | null
          severity?: string | null
          user_id?: string | null
        }
        Update: {
          alert_type?: string | null
          company_id?: string | null
          details?: Json | null
          detected_at?: string | null
          id?: number | null
          severity?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "security_alerts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      v_security_definer_no_search_path: {
        Row: {
          args: string | null
          function_name: unknown
          oid: unknown
          schema: unknown
        }
        ComputedFields: never
        Relationships: []
      }
      v_storage_policies_by_bucket: {
        Row: {
          bucket_id: string | null
          bucket_name: string | null
          bucket_public: boolean | null
          policy_action: string | null
          policy_cmd: unknown
          policy_name: unknown
          using_clause: string | null
          with_check_clause: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_sync_dashboard: {
        Row: {
          attempts: number | null
          entity: string | null
          events: number | null
          newest: string | null
          oldest: string | null
          state: string | null
          with_errors: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_sync_health: {
        Row: {
          dead_last_hour: number | null
          dead_open: number | null
          in_flight: number | null
          last_activity: string | null
          queue_depth: number | null
          stale: number | null
          verified_total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_tables_without_rls: {
        Row: {
          schema: unknown
          table_name: unknown
        }
        ComputedFields: never
        Relationships: []
      }
      vw_income_statement: {
        Row: {
          cogs: number | null
          company_id: string | null
          gross_profit: number | null
          net_margin_pct: number | null
          net_profit: number | null
          operating_expenses: number | null
          total_expenses_including_cogs: number | null
          total_revenue: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fk_journal_entry_lines_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_inventory_summary: {
        Row: {
          company_id: string | null
          cost_value: number | null
          margin_pct: number | null
          name_ar: string | null
          product_id: string | null
          sale_value: number | null
          sku: string | null
          total_qty: number | null
          unit_cost: number | null
          unit_price: number | null
          warehouse_count: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fk_product_stock_company"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_inventory_valuation: {
        Row: {
          company_id: string | null
          cost_price: number | null
          name_ar: string | null
          part_number: string | null
          product_id: string | null
          total_quantity: number | null
          total_value: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_sys_event_bus_health: {
        Row: {
          avg_processing_time_seconds_24h: number | null
          company_id: string | null
          dead_letter_events: number | null
          failed_events: number | null
          pending_events: number | null
          processed_last_24h: number | null
          processing_events: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_sys_infrastructure_metrics: {
        Row: {
          active_workers: number | null
          avg_workflow_duration_seconds: number | null
          dlq_count: number | null
          event_lag: number | null
          failed_jobs: number | null
          notification_failures: number | null
          pending_jobs_queue_depth: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_sys_queue_metrics: {
        Row: {
          completed_last_24h: number | null
          dead_letter_jobs: number | null
          failed_jobs: number | null
          job_type: string | null
          pending_jobs: number | null
          processing_jobs: number | null
          retrying_jobs: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sys_job_queue_job_type_fkey"
            columns: ["job_type"]
            isOneToOne: false
            referencedRelation: "sys_job_types"
            referencedColumns: ["job_type"]
          },
        ]
      }
      vw_sys_workflow_metrics: {
        Row: {
          active_instances: number | null
          avg_duration_seconds: number | null
          company_id: string | null
          completed_instances: number | null
          failed_instances: number | null
          sla_breaches: number | null
          workflow_name: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_trial_balance: {
        Row: {
          account_type: string | null
          code: string | null
          company_id: string | null
          name_ar: string | null
          net_balance: number | null
          total_credit: number | null
          total_debit: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      add_audit_session_item: {
        Args: { p_product_id: string; p_session_id: string }
        Returns: Json
      }
      add_vin_parts_to_inventory: {
        Args: { p_company_id: string; p_parts: Json; p_vehicle: Json }
        Returns: Json
      }
      adjust_stock_atomic: {
        Args: {
          p_company_id: string
          p_product_id: string
          p_target_quantity: number
          p_user_id?: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      admin_assign_company_plan: {
        Args: { p_company_id: string; p_plan_id: string }
        Returns: boolean
      }
      admin_recalculate_all_stock: {
        Args: { p_company_id: string; p_force?: boolean }
        Returns: Json
      }
      admin_resolve_security_alert: {
        Args: { p_alert_id: number; p_notes?: string }
        Returns: boolean
      }
      admin_update_system_config: {
        Args: { p_key: string; p_value: Json }
        Returns: boolean
      }
      ai_check_budget_kill_switch: {
        Args: { p_company_id: string; p_estimated_cost_usd?: number }
        Returns: Json
      }
      ai_executive_kpi_snapshot: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_period_days?: number
        }
        Returns: Json
      }
      ai_financial_audit_signals: {
        Args: { p_company_id: string; p_days?: number; p_limit?: number }
        Returns: Json
      }
      ai_generate_morning_brief_snapshots: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      ai_get_operations_summary: {
        Args: { p_company_id: string; p_days?: number }
        Returns: Json
      }
      ai_get_unembedded_products: {
        Args: { p_company_id: string; p_limit?: number }
        Returns: {
          embed_text: string
          product_id: string
        }[]
      }
      ai_hybrid_product_search: {
        Args: {
          p_company_id: string
          p_limit?: number
          p_query: string
          p_query_embedding?: string
        }
        Returns: {
          brand: string
          cost_price: number
          match_score: number
          match_type: string
          name_ar: string
          part_number: string
          product_id: string
          purchase_price: number
          sale_price: number
          sku: string
        }[]
      }
      ai_inventory_intelligence: {
        Args: {
          p_company_id: string
          p_days_lookback?: number
          p_limit?: number
        }
        Returns: Json
      }
      ai_log_usage: {
        Args: {
          p_company_id: string
          p_completion_tokens?: number
          p_cost_usd?: number
          p_latency_ms?: number
          p_model: string
          p_prompt_tokens?: number
          p_success?: boolean
          p_task_type: string
        }
        Returns: string
      }
      ai_recall_memories: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_limit?: number
          p_memory_type?: string
          p_query?: string
        }
        Returns: {
          branch_id: string
          confidence: number
          content: string
          id: string
          memory_type: string
          source_ref: string
          title: string
          updated_at: string
          verification_status: string
          version: number
        }[]
      }
      ai_record_audit_or_feedback: {
        Args: {
          p_accepted?: boolean
          p_action_name: string
          p_details?: Json
          p_erp_reference_id?: string
          p_event_category: string
          p_status?: string
        }
        Returns: string
      }
      ai_save_document_extraction: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_confidence_map?: Json
          p_doc_type: string
          p_extracted_json: Json
          p_file_hash: string
          p_matched_items?: Json
          p_storage_path?: string
          p_validation_warnings?: Json
        }
        Returns: Json
      }
      ai_save_product_embeddings: {
        Args: { p_company_id: string; p_items: Json }
        Returns: number
      }
      ai_sync_product_index_batch: {
        Args: { p_batch_size?: number }
        Returns: Json
      }
      ai_toggle_kill_switch: {
        Args: {
          p_active: boolean
          p_company_id: string
          p_daily_limit_usd?: number
          p_monthly_limit_usd?: number
        }
        Returns: Json
      }
      ai_upsert_memory: {
        Args: {
          p_branch_id?: string
          p_change_reason?: string
          p_company_id: string
          p_confidence?: number
          p_content: string
          p_expires_at?: string
          p_memory_id?: string
          p_memory_type: string
          p_source_ref?: string
          p_title: string
          p_verification_status?: string
        }
        Returns: Json
      }
      archive_old_audit_logs: {
        Args: { p_batch_size?: number; p_days_to_keep?: number }
        Returns: number
      }
      assemble_kit: {
        Args: {
          p_company_id: string
          p_kit_product_id: string
          p_quantity: number
          p_user_id: string
          p_warehouse_id: string
        }
        Returns: undefined
      }
      assert_account_belongs_to_company: {
        Args: {
          p_account_id: string
          p_company_id: string
          p_param_name?: string
        }
        Returns: undefined
      }
      assert_party_belongs_to_company: {
        Args: {
          p_company_id: string
          p_param_name?: string
          p_party_id: string
        }
        Returns: undefined
      }
      assert_product_belongs_to_company: {
        Args: {
          p_company_id: string
          p_param_name?: string
          p_product_id: string
        }
        Returns: undefined
      }
      assign_debt_parties: {
        Args: {
          p_collector_id?: string
          p_company_id: string
          p_notes?: string
          p_party_ids: string[]
          p_priority?: string
        }
        Returns: number
      }
      audit_accounting_consistency: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: Json
      }
      audit_write: {
        Args: {
          p_action: string
          p_company_id: string
          p_details?: Json
          p_entity: string
          p_entity_id: string
        }
        Returns: string
      }
      auto_journal_from_invoice: {
        Args: { p_invoice_id: string }
        Returns: string
      }
      break_overdue_promises: {
        Args: { p_company_id: string }
        Returns: string[]
      }
      bulk_adjust_stock: {
        Args: {
          p_adjustments: Json
          p_company_id: string
          p_reason?: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      bulk_convert_sales_invoices_currency_v1: {
        Args: {
          p_exchange_rate?: number
          p_invoice_ids: string[]
          p_target_currency: string
        }
        Returns: Json
      }
      bulk_update_product_prices: {
        Args: { p_company_id: string; p_updates: Json }
        Returns: Json
      }
      calculate_product_cogs: {
        Args: { p_company_id: string; p_product_id: string }
        Returns: {
          avg_cost_sar: number
          cogs_sar: number
          current_stock: number
          product_id: string
          product_name: string
          qty_sold: number
          stock_value_sar: number
          total_cost_sar: number
          total_purchased: number
        }[]
      }
      check_rate_limit: {
        Args: {
          p_company_id: string
          p_endpoint: string
          p_max_requests?: number
          p_window_seconds?: number
        }
        Returns: boolean
      }
      check_stock_availability: {
        Args: {
          p_product_id: string
          p_requested_qty: number
          p_warehouse_id: string
        }
        Returns: boolean
      }
      claim_debt_reminders: {
        Args: { p_company_id?: string; p_limit?: number }
        Returns: {
          attempts: number
          channel: string
          company_id: string
          message_text: string
          party_id: string
          party_name: string
          party_phone: string
          provider_key: string
          provider_kind: string
          provider_sender: string
          provider_url: string
          queue_id: string
          recipient: string
          step_key: string
        }[]
      }
      cleanup_old_audit_logs: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_records: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      commit_daily_reconciliation: {
        Args: {
          p_actual_cash_counted: number
          p_branch_id: string
          p_card_terminal_receipt_total: number
          p_cash_denominations: Json
          p_cash_handed_to_owner: number
          p_cash_rates?: Json
          p_company_id: string
          p_date: string
          p_float_retained_for_tomorrow: number
          p_notes?: string
          p_opening_float: number
          p_variance_reason?: string
        }
        Returns: Json
      }
      commit_expense_v2: {
        Args: { p_company_id: string; p_data: Json; p_user_id: string }
        Returns: Json
      }
      commit_payment: {
        Args: {
          p_amount: number
          p_branch_id?: string
          p_cash_account_id: string
          p_company_id: string
          p_counterparty_id?: string
          p_counterparty_type?: string
          p_currency_code?: string
          p_date: string
          p_description?: string
          p_exchange_rate?: number
          p_foreign_amount?: number
          p_payment_method?: string
          p_reference_number?: string
          p_type: string
          p_user_id: string
        }
        Returns: Json
      }
      commit_purchase_invoice: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency?: string
          p_due_date?: string
          p_exchange_rate?: number
          p_idempotency_key?: string
          p_invoice_number?: string
          p_issue_date?: string
          p_items: Json
          p_notes?: string
          p_paid_amount?: number
          p_payment_account_id?: string
          p_payment_method?: string
          p_supplier_id: string
          p_user_id: string
        }
        Returns: Json
      }
      commit_purchase_return: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency: string
          p_exchange_rate: number
          p_idempotency_key?: string
          p_issue_date?: string
          p_items: Json
          p_notes: string
          p_payment_method?: string
          p_reference_invoice_id?: string
          p_return_reason?: string
          p_status?: string
          p_supplier_id: string
          p_user_id: string
        }
        Returns: Json
      }
      commit_sale_return: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency?: string
          p_exchange_rate?: number
          p_items: Json
          p_notes?: string
          p_party_id: string
          p_reference_invoice_id?: string
          p_return_reason?: string
          p_user_id: string
        }
        Returns: Json
      }
      commit_sales_invoice_v2: {
        Args: {
          p_branch_id?: string
          p_currency_code?: string
          p_due_date: string
          p_exchange_rate?: number
          p_idempotency_key?: string
          p_invoice_date: string
          p_items: Json
          p_notes?: string
          p_paid_amount?: number
          p_party_id: string
          p_payment_account_id?: string
          p_payment_type?: string
        }
        Returns: string
      }
      commit_sales_requisition: {
        Args: { p_company_id: string; p_data: Json; p_user_id: string }
        Returns: Json
      }
      complete_debt_task: {
        Args: {
          p_activity_id: string
          p_next_action_date?: string
          p_notes?: string
          p_outcome?: string
        }
        Returns: {
          activity_id: string
          next_action_id: string
        }[]
      }
      complete_promise: {
        Args: {
          p_company_id: string
          p_payment_id?: string
          p_promise_id: string
        }
        Returns: undefined
      }
      convert_quotation_to_invoice: {
        Args: {
          p_due_date?: string
          p_issue_date?: string
          p_notes?: string
          p_quotation_id: string
        }
        Returns: string
      }
      convert_quotation_to_po_transactional: {
        Args: {
          p_company_id: string
          p_expected_delivery_date?: string
          p_notes?: string
          p_quotation_id: string
        }
        Returns: Json
      }
      create_branch_with_default_warehouse: {
        Args: {
          p_address?: string
          p_code?: string
          p_company_id: string
          p_email?: string
          p_integration_mode?: string
          p_is_main?: boolean
          p_name: string
          p_phone?: string
          p_status?: string
        }
        Returns: Json
      }
      create_cashbox: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency_code?: string
          p_name?: string
          p_opening_balance?: number
        }
        Returns: Json
      }
      create_exchange_company: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency_code?: string
          p_name?: string
          p_opening_balance?: number
        }
        Returns: Json
      }
      create_financial_bond: {
        Args: {
          p_amount: number
          p_bond_type: string
          p_branch_id?: string
          p_cash_account_id?: string
          p_commission_account_id?: string
          p_commission_amount?: number
          p_company_id: string
          p_counterparty_id?: string
          p_counterparty_type?: string
          p_currency_code?: string
          p_date?: string
          p_description?: string
          p_exchange_rate?: number
          p_foreign_amount?: number
          p_idempotency_key?: string
          p_invoice_id?: string
          p_payment_method?: string
          p_settlement_amount?: number
          p_settlement_currency_code?: string
          p_settlement_exchange_rate?: number
          p_user_id?: string
        }
        Returns: Json
      }
      create_purchase_quotation_v1: {
        Args: {
          p_company_id: string
          p_currency_code?: string
          p_delivery_terms?: string
          p_exchange_rate?: number
          p_issue_date: string
          p_items: Json
          p_notes?: string
          p_party_id: string
          p_payment_terms?: string
          p_quotation_number: string
          p_rfq_group_id?: string
          p_valid_until?: string
        }
        Returns: Json
      }
      create_quotation: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency_code?: string
          p_delivery_terms?: string
          p_discount_amount?: number
          p_exchange_rate?: number
          p_idempotency_key?: string
          p_issue_date: string
          p_items?: Json
          p_notes?: string
          p_party_id: string
          p_payment_terms?: string
          p_terms_and_conditions?: string
          p_valid_until?: string
        }
        Returns: Json
      }
      create_stock_transfer: {
        Args: {
          p_company_id: string
          p_from_warehouse: string
          p_idempotency_key?: string
          p_items: Json
          p_notes?: string
          p_to_warehouse: string
          p_user_id: string
        }
        Returns: Json
      }
      create_stock_transfer_request: {
        Args: {
          p_company_id: string
          p_notes?: string
          p_product_id: string
          p_quantity: number
          p_requester_branch_id: string
          p_source_branch_id: string
          p_user_id?: string
        }
        Returns: string
      }
      create_stock_transfer_requests_batch: {
        Args: {
          p_company_id: string
          p_items: Json
          p_notes?: string
          p_requester_branch_id: string
          p_source_branch_id: string
          p_user_id?: string
        }
        Returns: string
      }
      cron_aggregate_csp_reports: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cron_auto_block_honeypot_attackers: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cron_break_overdue_promises: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cron_cleanup_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cron_dispatch_debt_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cron_enqueue_debt_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cron_purge_csp_reports: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      delete_audit_session_item: {
        Args: {
          p_item_id?: string
          p_product_id?: string
          p_session_id: string
        }
        Returns: Json
      }
      delete_product_safe: { Args: { p_product_id: string }; Returns: Json }
      disassemble_kit: {
        Args: {
          p_company_id: string
          p_kit_product_id: string
          p_quantity: number
          p_user_id: string
          p_warehouse_id: string
        }
        Returns: undefined
      }
      enforce_rate_limit: {
        Args: {
          p_company_id: string
          p_endpoint: string
          p_max_requests: number
          p_window_seconds: number
        }
        Returns: undefined
      }
      enqueue_debt_reminder: {
        Args: {
          p_channel: string
          p_company_id: string
          p_idempotency_key?: string
          p_message_text: string
          p_party_id: string
          p_recipient?: string
          p_step_key?: string
          p_template_id?: string
        }
        Returns: {
          queue_id: string
          was_duplicate: boolean
        }[]
      }
      ensure_vehicle: {
        Args: {
          p_body_type?: string
          p_drive_type?: string
          p_engine?: string
          p_fuel_type?: string
          p_make: string
          p_model?: string
          p_region?: string
          p_transmission?: string
          p_year?: number
        }
        Returns: string
      }
      extend_company_trial: {
        Args: { p_company_id: string; p_days: number }
        Returns: Json
      }
      finalize_audit_session: {
        Args: { p_items: Json; p_session_id: string; p_user_id: string }
        Returns: Json
      }
      find_existing_inventory_product: {
        Args: {
          p_alt_numbers?: Json
          p_company_id: string
          p_description?: string
          p_part_number?: string
        }
        Returns: {
          match_tier: string
          product_id: string
        }[]
      }
      fn_accounting_health_check: {
        Args: { p_company_id?: string }
        Returns: {
          check_name: string
          details: string
          issue_count: number
          severity: string
        }[]
      }
      fn_adjust_product_stock_allocation: {
        Args: {
          p_company_id: string
          p_damaged_delta?: number
          p_product_id: string
          p_reason?: string
          p_reserved_delta?: number
          p_warehouse_id: string
        }
        Returns: Json
      }
      fn_archive_old_audit_logs: {
        Args: { p_batch_limit?: number; p_retention_days?: number }
        Returns: Json
      }
      fn_assert_active_currency_treasury_account: {
        Args: {
          p_account_id: string
          p_company_id: string
          p_currency_code: string
          p_label?: string
        }
        Returns: undefined
      }
      fn_assert_branch_access: {
        Args: { p_branch_id: string; p_company_id: string }
        Returns: undefined
      }
      fn_assert_company_access: {
        Args: { p_company_id: string }
        Returns: undefined
      }
      fn_audit_erp_integrity: { Args: { p_company_id: string }; Returns: Json }
      fn_audit_invoice_paid_drift: {
        Args: { p_apply?: boolean; p_company_id: string }
        Returns: {
          out_action: string
          out_advance: number
          out_allocations: number
          out_drift: number
          out_expected: number
          out_invoice_id: string
          out_invoice_number: string
          out_paid: number
          out_party: string
          out_status: string
          out_total: number
        }[]
      }
      fn_auth_all_branch_companies: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      fn_auth_allowed_branches: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      fn_backfill_missing_invoice_journals: {
        Args: { p_company_id?: string }
        Returns: {
          action_taken: string
          invoice_number: string
          status: string
        }[]
      }
      fn_branch_uses_legacy_mz_accounts: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: boolean
      }
      fn_can_access_chat_channel: {
        Args: { p_channel_id: string; p_user_id: string }
        Returns: boolean
      }
      fn_canonical_party_balances: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: {
          is_collectible: boolean
          last_activity_date: string
          net_base_balance: number
          party_id: string
          party_type: string
          transaction_count: number
        }[]
      }
      fn_canonical_party_currency_balances: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: {
          base_balance: number
          currency_balance: number
          currency_code: string
          is_collectible: boolean
          last_activity_date: string
          party_id: string
          party_type: string
          transaction_count: number
        }[]
      }
      fn_cash_counts_to_base: {
        Args: { p_base_currency: string; p_counts: Json; p_rates: Json }
        Returns: Json
      }
      fn_claim_next_autonomous_job: {
        Args: { p_lock_timeout_seconds?: number; p_worker_id: string }
        Returns: {
          attempts: number
          company_id: string
          completed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          idempotency_key: string
          job_type: string
          locked_at: string | null
          locked_by: string | null
          max_attempts: number
          next_retry_at: string | null
          payload: NonNullable<Json>
          status: string
          timeout_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "inv_autonomous_jobs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fn_close_fiscal_year: {
        Args: { p_created_by?: string; p_fiscal_year_id: string }
        Returns: Json
      }
      fn_create_ai_purchase_order_atomic: {
        Args: {
          p_buyer_id: string
          p_company_id: string
          p_idempotency_key: string
          p_product_id: string
          p_product_name: string
          p_quantity: number
          p_reason: string
          p_supplier_id: string
          p_unit_cost: number
        }
        Returns: Json
      }
      fn_effective_line_cogs_base: {
        Args: {
          p_currency_code: string
          p_exchange_rate: number
          p_item_cost_price: number
          p_line_total: number
          p_product_cost_price: number
          p_product_purchase_price?: number
          p_quantity: number
        }
        Returns: number
      }
      fn_enqueue_autonomous_job: {
        Args: {
          p_company_id: string
          p_idempotency_key: string
          p_job_type: string
        }
        Returns: Json
      }
      fn_execute_ai_stock_transfer_atomic: {
        Args: {
          p_calculation_breakdown: Json
          p_company_id: string
          p_confidence_score: number
          p_decision_reason: string
          p_from_branch_id: string
          p_idempotency_key: string
          p_product_id: string
          p_quantity: number
          p_reason: string
          p_recommended_qty: number
          p_source_snapshot: Json
          p_to_branch_id: string
          p_urgency: string
        }
        Returns: Json
      }
      fn_extract_spare_part_category: {
        Args: { p_name: string }
        Returns: string
      }
      fn_find_duplicate_products_by_part_brand: {
        Args: {
          p_company_id: string
          p_limit?: number
          p_offset?: number
          p_search?: string
        }
        Returns: Json
      }
      fn_from_base_amount: {
        Args: {
          p_base_amount: number
          p_currency_code: string
          p_exchange_rate?: number
        }
        Returns: number
      }
      fn_get_account_id: {
        Args: { p_code: string; p_company_id: string }
        Returns: string
      }
      fn_get_default_cash_account: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency?: string
        }
        Returns: string
      }
      fn_get_inventory_intelligence_products_page: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_limit?: number
          p_lookback_days?: number
          p_offset?: number
          p_search?: string
        }
        Returns: Json
      }
      fn_get_inventory_intelligence_snapshot: {
        Args: { p_company_id: string; p_lookback_days?: number }
        Returns: Json
      }
      fn_get_inventory_intelligence_summary: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_lookback_days?: number
        }
        Returns: Json
      }
      fn_get_other_branch_treasury_account_ids: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: {
          account_id: string
        }[]
      }
      fn_get_product_categories_with_stats: {
        Args: { p_company_id: string }
        Returns: {
          hasAlert: boolean
          id: string
          name: string
          productsCount: number
          totalStock: number
          totalValue: number
        }[]
      }
      fn_get_vat_return_report: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_end_date: string
          p_start_date: string
        }
        Returns: Json
      }
      fn_has_all_branch_access: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      fn_invoice_to_base_amount: {
        Args: {
          p_amount: number
          p_currency_code: string
          p_exchange_rate?: number
        }
        Returns: number
      }
      fn_is_branch_scoped_row_allowed: {
        Args: { p_branch_id: string; p_company_id: string }
        Returns: boolean
      }
      fn_merge_duplicate_product: {
        Args: {
          p_company_id: string
          p_duplicate_id: string
          p_master_id: string
        }
        Returns: Json
      }
      fn_merge_duplicate_product_v2: {
        Args: {
          p_company_id: string
          p_duplicate_ids: string[]
          p_master_id: string
          p_overrides?: Json
        }
        Returns: Json
      }
      fn_merge_duplicate_products: {
        Args: { p_company_id: string; p_dry_run?: boolean }
        Returns: Json
      }
      fn_post_asset_depreciation: {
        Args: {
          p_asset_id: string
          p_created_by?: string
          p_period_date?: string
        }
        Returns: Json
      }
      fn_post_inventory_movement: {
        Args: {
          p_company_id: string
          p_created_by: string
          p_product_id: string
          p_quantity: number
          p_reference_id: string
          p_reference_type: string
          p_transaction_type: string
          p_unit_cost?: number
          p_warehouse_id: string
        }
        Returns: string
      }
      fn_process_cross_branch_sale: {
        Args: {
          p_company_id: string
          p_currency_code?: string
          p_customer_id: string
          p_exchange_rate?: number
          p_idempotency_key?: string
          p_items: Json
          p_payment_type: string
          p_seller_branch_id: string
          p_source_warehouse_id: string
          p_user_id: string
        }
        Returns: string
      }
      fn_reconciliation_rates: {
        Args: { p_company_id: string; p_date: string }
        Returns: Json
      }
      fn_reconciliation_tolerance: {
        Args: { p_company_id: string }
        Returns: number
      }
      fn_release_payment_allocations: {
        Args: { p_invoice_id?: string; p_payment_id?: string }
        Returns: undefined
      }
      fn_resolve_authorized_branch: {
        Args: { p_company_id: string; p_requested_branch_id?: string }
        Returns: string
      }
      fn_resolve_currency_eff_rate: {
        Args: {
          p_base_currency?: string
          p_currency_code: string
          p_exchange_rate: number
        }
        Returns: number
      }
      fn_revalue_foreign_currency: {
        Args: {
          p_account_id: string
          p_closing_rate: number
          p_company_id: string
          p_created_by?: string
          p_operator?: string
          p_period_date?: string
        }
        Returns: Json
      }
      fn_reverse_inventory_for_reference: {
        Args: {
          p_new_reference_type: string
          p_reference_id: string
          p_source_reference_types: string[]
        }
        Returns: undefined
      }
      fn_reverse_journal_entries: {
        Args: {
          p_company_id: string
          p_created_by: string
          p_description_prefix: string
          p_new_reference_type: string
          p_source_reference_id: string
          p_source_reference_types: string[]
        }
        Returns: string[]
      }
      fn_run_all_assets_depreciation: {
        Args: {
          p_company_id: string
          p_created_by?: string
          p_period_date?: string
        }
        Returns: Json
      }
      fn_run_scheduled_inventory_intelligence: {
        Args: { p_company_id?: string }
        Returns: Json
      }
      fn_safe_numeric: { Args: { p_value: string }; Returns: number }
      fn_search_products_for_manual_merge_v1: {
        Args: {
          p_alternative_number?: string
          p_brand?: string
          p_company_id: string
          p_limit?: number
          p_name?: string
          p_offset?: number
          p_only_with_stock?: boolean
          p_part_number?: string
          p_query?: string
          p_size?: string
        }
        Returns: Json
      }
      fn_sync_invoice_return_status: {
        Args: { p_orig_invoice_id: string }
        Returns: undefined
      }
      fn_to_base_amount: {
        Args: {
          p_amount: number
          p_base_currency?: string
          p_currency_code: string
          p_exchange_rate?: number
        }
        Returns: number
      }
      fn_transition_expired_trials: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fn_transition_intelligence_decision: {
        Args: {
          p_company_id: string
          p_metadata?: Json
          p_reason?: string
          p_recommendation_id: string
          p_to_state: string
        }
        Returns: Json
      }
      generate_invoice_number: {
        Args: { p_branch_id?: string; p_company_id: string; p_type: string }
        Returns: string
      }
      generate_payment_number: {
        Args: { p_company_id: string; p_type: string }
        Returns: string
      }
      get_account_ledger: {
        Args: {
          p_account_id: string
          p_branch_id?: string
          p_company_id: string
          p_from?: string
          p_to?: string
        }
        Returns: Json
      }
      get_admin_companies_count: {
        Args: { p_search?: string; p_status?: string }
        Returns: number
      }
      get_admin_companies_list: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
        }
        Returns: {
          base_currency: string
          branch_count: number
          created_at: string
          id: string
          invoice_count: number
          is_active: boolean
          name_ar: string
          name_en: string
          owner_email: string
          owner_id: string
          phone: string
          plan_id: string
          plan_name: string
          subscription_status: string
          tax_number: string
          trial_ends_at: string
          user_count: number
        }[]
      }
      get_admin_users_count: { Args: { p_search?: string }; Returns: number }
      get_admin_users_list: {
        Args: { p_limit?: number; p_offset?: number; p_search?: string }
        Returns: {
          companies_count: number
          company_names: string[]
          created_at: string
          email: string
          is_super_admin: boolean
          user_id: string
        }[]
      }
      get_all_parties: {
        Args: { p_company_id: string; p_status?: string; p_type?: string }
        Returns: {
          address: string
          avg_rating: number
          balance: number
          category_id: string
          category_name: string
          company_id: string
          created_at: string
          credit_limit: number
          customer_since: string
          customer_type: string
          delivery_lead_days: number
          email: string
          id: string
          is_active_supplier: boolean
          last_invoice_date: string
          last_purchase_date: string
          lead_source: string
          loyalty_points: number
          min_order_amount: number
          name: string
          payment_terms_days: number
          phone: string
          preferred_contact_method: string
          status: string
          supplier_type: string
          tax_number: string
          total_invoices_count: number
          total_orders_count: number
          total_paid_amount: number
          total_purchases_amount: number
          type: string
          updated_at: string
        }[]
      }
      get_all_products: {
        Args: {
          p_company_id: string
          p_status?: string
          p_warehouse_id?: string
        }
        Returns: {
          alternative_numbers: string
          barcode: string
          brand: string
          category_id: string
          category_name: string
          company_id: string
          core_charge_amount: number
          cost_price: number
          created_at: string
          deleted_at: string
          description: string
          has_core_charge: boolean
          id: string
          image_url: string
          is_kit: boolean
          location: string
          min_stock_level: number
          name_ar: string
          part_number: string
          purchase_price: number
          sale_price: number
          size: string
          sku: string
          specifications: string
          status: string
          total_quantity: number
          unit: string
          updated_at: string
          warehouse_quantities: Json
        }[]
      }
      get_auth_branches: { Args: { p_company_id: string }; Returns: string[] }
      get_auth_companies: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      get_auth_company_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_bonds_stats: {
        Args: { p_branch_id?: string; p_company_id: string; p_period?: string }
        Returns: Json
      }
      get_branch_mirror_delta: {
        Args: {
          p_branch_id: string
          p_company_id: string
          p_entity?: string
          p_limit?: number
          p_offset?: number
          p_since?: string
        }
        Returns: Json
      }
      get_cash_account: {
        Args: { p_company_id: string; p_currency: string; p_method: string }
        Returns: string
      }
      get_cash_liquidity: { Args: { p_company_id: string }; Returns: number }
      get_changes_since: {
        Args: { p_company_id: string; p_since: string; p_tables?: string[] }
        Returns: Json
      }
      get_company_settings: { Args: { p_company_id: string }; Returns: Json }
      get_cross_branch_product_stock: {
        Args: {
          p_company_id: string
          p_exclude_branch_id?: string
          p_product_ids: string[]
        }
        Returns: {
          available_quantity: number
          branch_id: string
          branch_name: string
          product_id: string
          warehouse_id: string
          warehouse_name: string
        }[]
      }
      get_csp_nonce: { Args: Record<PropertyKey, never>; Returns: string }
      get_csp_reports_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_csp_reports_page: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          blocked_uri: string
          document_uri: string
          id: number
          received_at: string
          violated_directive: string
        }[]
      }
      get_currency_diffs_report: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: {
          balance: number
          currency_code: string
          id: string
          name: string
          unrealized_gain: number
        }[]
      }
      get_customer_bi_analytics: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_loyalty_segment?: string
          p_metric?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
        }
        Returns: {
          avg_invoice_value: number
          category_name: string
          collection_rate: number
          current_balance: number
          days_since_last_purchase: number
          first_purchase_date: string
          gross_profit: number
          growth_rate: number
          invoices_count: number
          last_purchase_date: string
          loyalty_segment: string
          margin_percent: number
          overdue_balance: number
          party_id: string
          party_name: string
          phone: string
          summary_champions_count: number
          summary_total_profit: number
          summary_total_revenue: number
          total_cost: number
          total_records: number
          total_revenue: number
        }[]
      }
      get_customer_credit_analytics_v1: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency?: string
          p_period_days?: number
        }
        Returns: Json
      }
      get_customer_stats: { Args: { p_company_id: string }; Returns: Json }
      get_daily_drawer_summary: {
        Args: { p_branch_id?: string; p_company_id: string; p_date: string }
        Returns: Json
      }
      get_dashboard_bundle: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: Json
      }
      get_dashboard_summary: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: Json
      }
      get_dashboard_totals: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: Json
      }
      get_dead_stock: {
        Args: {
          days_threshold?: number
          p_company_id: string
          p_limit?: number
          p_offset?: number
        }
        Returns: {
          cost_price: number
          days_since_last_sale: number
          id: string
          last_sale_date: string
          name_ar: string
          part_number: string
          sku: string
          stock_quantity: number
          total_value: number
        }[]
      }
      get_debt_analytics_summary: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: Json
      }
      get_debt_collectors: {
        Args: { p_company_id: string }
        Returns: {
          collector_id: string
          full_name: string
          role: string
        }[]
      }
      get_debt_followup_actions: {
        Args: { p_branch_id?: string; p_company_id: string; p_limit?: number }
        Returns: {
          action_id: string
          description: string
          is_overdue: boolean
          party_id: string
          party_name: string
          party_phone: string
          priority: string
          scheduled_at: string
          subject: string
        }[]
      }
      get_debt_followup_dashboard: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_critical_days?: number
          p_due_soon_days?: number
          p_limit?: number
          p_reminder_window_days?: number
        }
        Returns: {
          category: string
          classification: string
          credit_limit: number
          currency_code: string
          days_overdue: number
          escalation_stage: string
          has_broken_promise: boolean
          invoice_count: number
          last_contact_date: string
          last_reminded_at: string
          next_due_date: string
          oldest_due_date: string
          opening_balance: number
          outstanding_balance: number
          overdue_amount: number
          party_id: string
          party_name: string
          party_phone: string
          pending_promise_amount: number
          pending_promise_count: number
          pending_promise_date: string
          reminder_status: string
        }[]
      }
      get_debt_followup_dashboard_json: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_critical_days?: number
          p_due_soon_days?: number
          p_limit?: number
          p_reminder_window_days?: number
        }
        Returns: Json
      }
      get_debt_party_overview: {
        Args: { p_company_id: string; p_party_id: string }
        Returns: {
          category: string
          credit_limit: number
          due_today_amount: number
          has_broken_promise: boolean
          invoice_count: number
          last_contact_date: string
          last_reminded_at: string
          opening_balance: number
          overdue_amount: number
          party_id: string
          party_name: string
          party_phone: string
          pending_promise_amount: number
          pending_promise_count: number
          total_outstanding: number
        }[]
      }
      get_debt_priority_queue: {
        Args: {
          p_branch_id?: string
          p_bucket?: string
          p_collector_id?: string
          p_company_id: string
          p_limit?: number
        }
        Returns: {
          amount: number
          amount_base: number
          assigned_name: string
          assigned_to: string
          currency_code: string
          days_late: number
          days_since_contact: number
          due_at: string
          escalation_stage: string
          is_overdue: boolean
          next_action: string
          party_id: string
          party_name: string
          party_phone: string
          priority: string
          priority_score: number
          reference_info: string
          score_drivers: string[]
          task_id: string
          task_type: string
          urgency: string
        }[]
      }
      get_debt_reminder_queue: {
        Args: { p_company_id: string; p_limit?: number; p_status?: string }
        Returns: {
          attempts: number
          channel: string
          created_at: string
          error_info: string
          id: string
          message_text: string
          party_id: string
          party_name: string
          provider_message_id: string
          recipient: string
          sent_at: string
          status: string
          step_key: string
        }[]
      }
      get_debt_task_queue: {
        Args: {
          p_branch_id?: string
          p_collector_id?: string
          p_company_id: string
          p_limit?: number
          p_window_days?: number
        }
        Returns: {
          amount: number
          assigned_name: string
          assigned_to: string
          currency_code: string
          due_at: string
          escalation_stage: string
          is_overdue: boolean
          party_id: string
          party_name: string
          party_phone: string
          priority: string
          reference_info: string
          task_id: string
          task_type: string
          urgency: string
        }[]
      }
      get_debt_today_tasks: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: {
          amount: number
          currency_code: string
          party_id: string
          party_name: string
          party_phone: string
          reference_info: string
          task_type: string
          urgency: string
        }[]
      }
      get_entity_360_profile: {
        Args: {
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_entity_id: string
          p_entity_type: string
        }
        Returns: Json
      }
      get_executive_bi_summary: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_compare_period?: boolean
          p_date_from?: string
          p_date_to?: string
        }
        Returns: Json
      }
      get_expense_categories_summary: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: {
          category_name: string
          total_amount: number
        }[]
      }
      get_expense_stats: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: Json
      }
      get_inventory_bi_analytics: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: Json
      }
      get_inventory_margin_alerts: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_limit?: number
          p_min_margin_pct?: number
          p_offset?: number
        }
        Returns: Json
      }
      get_inventory_movements_feed: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_doc_type?: string
          p_end_date?: string
          p_limit?: number
          p_movement_type?: string
          p_offset?: number
          p_product_id?: string
          p_search?: string
          p_start_date?: string
        }
        Returns: {
          current_stock: number
          date: string
          doc_number: string
          doc_type: string
          id: string
          movement_type: string
          notes: string
          party_name: string
          product_brand: string
          product_id: string
          product_name: string
          product_part_number: string
          product_sku: string
          quantity: number
          reference_id: string
          unit_cost: number
          unit_price: number
          user_name: string
        }[]
      }
      get_inventory_valuation: { Args: { p_company_id: string }; Returns: Json }
      get_invoice_with_items: { Args: { p_invoice_id: string }; Returns: Json }
      get_item_movements_with_balance: {
        Args: { p_company_id: string; p_product_id: string }
        Returns: {
          balance_after: number
          branch_id: string
          date: string
          document_number: string
          id: string
          notes: string
          original_type: string
          quantity: number
          raw_quantity: number
          reference_type: string
          source_name: string
          source_user: string
          transaction_type: string
          warehouse_id: string
        }[]
      }
      get_item_movements_with_balance_v2: {
        Args: { p_company_id: string; p_product_id: string }
        Returns: {
          balance_after: number
          branch_id: string
          date: string
          doc_type: string
          document_number: string
          id: string
          notes: string
          original_type: string
          quantity: number
          raw_quantity: number
          reference_id: string
          reference_type: string
          source_name: string
          source_user: string
          transaction_type: string
          unit_cost: number
          unit_price: number
          warehouse_id: string
        }[]
      }
      get_low_stock_products: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: {
          id: string
          min_quantity: number
          name_ar: string
          quantity: number
        }[]
      }
      get_matching_inventory_products: {
        Args: {
          p_company_id: string
          p_vehicle_make: string
          p_vehicle_model?: string
          p_year?: number
        }
        Returns: Json
      }
      get_member_effective_permissions: {
        Args: { p_company_id: string; p_target_user_id: string }
        Returns: Json
      }
      get_monthly_performance: {
        Args: { p_branch_id?: string; p_company_id: string; p_year?: number }
        Returns: {
          expenses: number
          month_index: number
          month_name: string
          revenues: number
        }[]
      }
      get_next_invoice_number: {
        Args: { p_company_id: string; p_type?: string }
        Returns: string
      }
      get_next_journal_entry_number: {
        Args: { p_company_id: string }
        Returns: number
      }
      get_next_requisition_number: {
        Args: { p_company_id: string }
        Returns: string
      }
      get_next_sequence: {
        Args: { p_company_id: string; p_sequence_name: string }
        Returns: string
      }
      get_overdue_invoices: {
        Args: { p_company_id: string; p_type?: string }
        Returns: {
          aging_bucket: string
          currency_code: string
          days_overdue: number
          due_date: string
          invoice_id: string
          invoice_number: string
          issue_date: string
          paid_amount: number
          party_id: string
          party_name: string
          party_phone: string
          remaining: number
          total_amount: number
        }[]
      }
      get_owner_reconciliation_report: {
        Args: {
          p_as_of_date?: string
          p_branch_id?: string
          p_company_id: string
        }
        Returns: Json
      }
      get_paginated_invoices: {
        Args: {
          p_company_id: string
          p_from_date?: string
          p_order_by?: string
          p_order_dir?: string
          p_page?: number
          p_page_size?: number
          p_party_id?: string
          p_search?: string
          p_status?: string
          p_to_date?: string
          p_type?: string
        }
        Returns: Json
      }
      get_party_all_balances: {
        Args: { p_company_id: string; p_party_id: string }
        Returns: {
          balance: number
          currency_code: string
          last_activity_date: string
          party_id: string
          transaction_count: number
        }[]
      }
      get_party_balance_by_currency: {
        Args: {
          p_company_id: string
          p_currency_code: string
          p_party_id: string
        }
        Returns: {
          balance: number
          currency_code: string
          last_activity_date: string
          party_id: string
          transaction_count: number
        }[]
      }
      get_party_balances_by_branch_json: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: Json
      }
      get_party_balances_by_company: {
        Args: { p_company_id: string }
        Returns: {
          balance: number
          party_id: string
          type: string
        }[]
      }
      get_party_balances_by_company_json: {
        Args: { p_company_id: string }
        Returns: Json
      }
      get_party_collection_timeline: {
        Args: { p_company_id: string; p_limit?: number; p_party_id: string }
        Returns: {
          activity_type: string
          completed_at: string
          created_at: string
          creator_name: string
          description: string
          id: string
          outcome: string
          priority: string
          scheduled_at: string
          status: string
          subject: string
        }[]
      }
      get_party_currencies_by_branch_json: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: Json
      }
      get_party_currencies_by_company: {
        Args: { p_company_id: string }
        Returns: {
          balance: number
          currency_code: string
          last_activity_date: string
          party_id: string
          transaction_count: number
        }[]
      }
      get_party_currencies_by_company_json: {
        Args: { p_company_id: string }
        Returns: Json
      }
      get_party_statement: {
        Args: {
          p_company_id: string
          p_currency_code?: string
          p_from_date?: string
          p_party_id: string
          p_to_date?: string
        }
        Returns: Json
      }
      get_party_statement_v2: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency_code?: string
          p_from_date?: string
          p_party_id: string
          p_to_date?: string
        }
        Returns: Json
      }
      get_party_summary: { Args: { p_party_id: string }; Returns: Json }
      get_platform_service_telemetry: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_platform_system_metrics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_popular_products: {
        Args: { p_company_id: string; p_limit?: number }
        Returns: {
          barcode: string
          brand: string
          category_name: string
          cost_price: number
          id: string
          image_url: string
          min_stock_level: number
          name_ar: string
          part_number: string
          sale_price: number
          sales_count: number
          sku: string
          status: string
          total_stock: number
        }[]
      }
      get_potential_duplicates: {
        Args: { p_company_id: string; p_type?: string }
        Returns: {
          id1: string
          id2: string
          name1: string
          name2: string
          phone1: string
          phone2: string
          similarity: number
        }[]
      }
      get_product_analytics: {
        Args: { p_company_id: string; p_days?: number; p_product_id: string }
        Returns: {
          avg_sale_price: number
          current_stock: number
          gross_profit: number
          total_cost: number
          total_purchased: number
          total_revenue: number
          total_sold: number
          transaction_count: number
        }[]
      }
      get_product_bi_analytics: {
        Args: {
          p_branch_id?: string
          p_category_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
          p_view_type?: string
        }
        Returns: {
          brand_name: string
          category_name: string
          current_stock: number
          days_sales_inventory: number
          gross_margin_percent: number
          gross_profit: number
          last_purchase_date: string
          last_sale_date: string
          movement_classification: string
          net_quantity_sold: number
          product_id: string
          product_name: string
          product_sku: string
          quantity_returned: number
          quantity_sold: number
          return_rate_percent: number
          stock_valuation_cost: number
          summary_stock_valuation: number
          summary_total_cogs: number
          summary_total_profit: number
          summary_total_revenue: number
          times_sold: number
          total_cogs: number
          total_discount_given: number
          total_records: number
          total_revenue: number
          turnover_ratio: number
        }[]
      }
      get_product_bi_analytics_v2: {
        Args: {
          p_branch_id?: string
          p_brand?: string
          p_category_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
          p_view_type?: string
        }
        Returns: {
          alternative_numbers: string
          brand_name: string
          category_name: string
          current_stock: number
          days_sales_inventory: number
          gross_margin_percent: number
          gross_profit: number
          last_purchase_date: string
          last_sale_date: string
          movement_classification: string
          net_quantity_sold: number
          part_number: string
          product_id: string
          product_name: string
          product_sku: string
          quantity_returned: number
          quantity_sold: number
          return_rate_percent: number
          stock_valuation_cost: number
          summary_stock_valuation: number
          summary_total_cogs: number
          summary_total_profit: number
          summary_total_revenue: number
          times_sold: number
          total_cogs: number
          total_discount_given: number
          total_records: number
          total_revenue: number
          turnover_ratio: number
          unit: string
        }[]
      }
      get_product_fitment: {
        Args: { p_company_id: string; p_id: string }
        Returns: {
          fitment_id: string
          make: string
          model: string
          notes: string
          submodel: string
          vehicle_id: string
          year_end: number
          year_start: number
        }[]
      }
      get_product_stock_history: {
        Args: {
          p_company_id: string
          p_from_date?: string
          p_limit?: number
          p_product_id: string
          p_to_date?: string
          p_warehouse_id?: string
        }
        Returns: {
          created_by: string
          id: string
          invoice_number: string
          quantity: number
          reference_id: string
          reference_type: string
          running_balance: number
          transaction_date: string
          transaction_type: string
          warehouse_id: string
          warehouse_name: string
        }[]
      }
      get_products_page: {
        Args: {
          p_category_id?: string
          p_company_id: string
          p_low_stock?: boolean
          p_page?: number
          p_page_size?: number
          p_search?: string
          p_status?: string
          p_warehouse_id?: string
        }
        Returns: Json
      }
      get_products_paged: {
        Args: {
          p_company_id: string
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
        }
        Returns: {
          alternative_numbers: string
          barcode: string
          brand: string
          category: Json
          category_id: string
          company_id: string
          created_at: string
          description: string
          id: string
          image_url: string
          is_core: boolean
          min_stock_level: number
          name_ar: string
          part_number: string
          purchase_price: number
          sale_price: number
          size: string
          sku: string
          status: string
          stock: Json
          unit: string
          updated_at: string
        }[]
      }
      get_products_with_stock: {
        Args: { p_company_id: string }
        Returns: {
          brand: string
          category_id: string
          company_id: string
          id: string
          is_core: boolean
          min_stock_level: number
          name_ar: string
          part_number: string
          purchase_price: number
          sale_price: number
          size: string
          sku: string
          stock: Json
          unit: string
        }[]
      }
      get_purchase_stats: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: Json
      }
      get_purchases_stats_summary: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency?: string
          p_date_from?: string
          p_date_to?: string
          p_payment_method?: string
        }
        Returns: Json
      }
      get_requisition_low_stock_items: {
        Args: { p_branch_id?: string; p_company_id: string; p_limit?: number }
        Returns: {
          brand: string
          current_qty: number
          id: string
          min_stock_level: number
          name_ar: string
          part_number: string
          sku: string
          sold_90d: number
          suggested_qty: number
        }[]
      }
      get_sales_analytics: {
        Args: {
          p_company_id: string
          p_end_date?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_sales_bi_analytics: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: Json
      }
      get_sales_chart_data: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: {
          date: string
          expenses: number
          name: string
          profit: number
          purchases: number
          sales: number
          value: number
        }[]
      }
      get_sales_stats: { Args: { p_company_id: string }; Returns: Json }
      get_sales_stats_summary: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: Json
      }
      get_security_alerts_count: {
        Args: { p_resolved?: boolean }
        Returns: number
      }
      get_security_alerts_page: {
        Args: { p_limit?: number; p_offset?: number; p_resolved?: boolean }
        Returns: {
          alert_type: string
          company_id: string
          details: Json
          detected_at: string
          id: number
          resolution_notes: string
          resolved_at: string
          resolved_by: string
          severity: string
          source_ip: string
          user_agent: string
          user_id: string
        }[]
      }
      get_similar_products: {
        Args: { p_company_id: string; p_name: string }
        Returns: {
          id: string
          name_ar: string
          similarity_score: number
        }[]
      }
      get_statement_transaction_details: {
        Args: {
          p_company_id: string
          p_reference_id: string
          p_reference_type: string
        }
        Returns: Json
      }
      get_stock_valuation: { Args: { p_company_id: string }; Returns: Json }
      get_super_admins_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_supplier_bi_analytics: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_metric?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
        }
        Returns: {
          avg_bill_value: number
          category_name: string
          current_balance: number
          distinct_products_count: number
          first_bill_date: string
          growth_rate: number
          invoices_count: number
          last_bill_date: string
          overdue_dues: number
          payment_ratio: number
          phone: string
          summary_avg_payment_ratio: number
          summary_total_dues: number
          summary_total_purchases: number
          supplier_id: string
          supplier_name: string
          total_items_supplied: number
          total_paid: number
          total_purchases: number
          total_records: number
        }[]
      }
      get_supplier_portal_context: { Args: { p_token: string }; Returns: Json }
      get_supplier_price_comparison: {
        Args: {
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
        }
        Returns: {
          avg_price: number
          invoices_count: number
          last_purchase_date: string
          last_purchase_price: number
          max_price: number
          min_price: number
          product_id: string
          product_name: string
          product_sku: string
          supplier_id: string
          supplier_name: string
          total_qty_purchased: number
          total_records: number
        }[]
      }
      get_supplier_price_comparison_v2: {
        Args: {
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_page?: number
          p_page_size?: number
          p_search?: string
        }
        Returns: {
          avg_price: number
          brand_name: string
          invoices_count: number
          last_purchase_date: string
          last_purchase_price: number
          max_price: number
          min_price: number
          part_number: string
          product_id: string
          product_name: string
          product_sku: string
          supplier_id: string
          supplier_name: string
          total_qty_purchased: number
          total_records: number
        }[]
      }
      get_top_customers_by_revenue: {
        Args: { p_company_id: string; p_limit?: number }
        Returns: {
          id: string
          invoice_count: number
          name: string
          total_revenue: number
        }[]
      }
      get_top_products_and_customers: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_limit?: number
          p_sort_by?: string
        }
        Returns: {
          top_customers: Json
          top_products: Json
        }[]
      }
      get_top_selling_products: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_days?: number
          p_limit?: number
        }
        Returns: {
          category_id: string
          gross_profit: number
          id: string
          name_ar: string
          sku: string
          total_cost: number
          total_revenue: number
          total_sold: number
        }[]
      }
      get_unified_expense_stats: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: Json
      }
      get_unified_expenses: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
        }
        Returns: {
          amount: number
          branch_id: string
          category_group: string
          category_id: string
          category_name: string
          created_at: string
          currency_code: string
          description: string
          exchange_rate: number
          expense_date: string
          id: string
          is_journal_sourced: boolean
          payment_method: string
          status: string
          voucher_number: string
        }[]
      }
      get_user_branch_id: { Args: { p_company_id: string }; Returns: string }
      get_user_company_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_user_permissions:
        | {
            Args: Record<PropertyKey, never>
            Returns: {
              permission: string
            }[]
          }
        | {
            Args: { p_company_id: string }
            Returns: {
              permission: string
            }[]
          }
      get_user_profile: { Args: { p_user_id?: string }; Returns: Json }
      get_user_role:
        | { Args: Record<PropertyKey, never>; Returns: string }
        | { Args: { p_company_id: string }; Returns: string }
      get_user_supplier_id: { Args: { p_user_id?: string }; Returns: string }
      get_vehicle_products: {
        Args: { p_company_id: string; v_id: string }
        Returns: {
          fitment_id: string
          name: string
          notes: string
          part_number: string
          price: number
          product_id: string
          sku: string
          total_stock: number
        }[]
      }
      get_warehouses_with_stats: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: {
          id: string
          itemCount: number
          location: string
          name_ar: string
          stockValue: number
          totalStock: number
        }[]
      }
      gn_pull: {
        Args: {
          p_after_key?: string
          p_after_ts?: string
          p_entity: string
          p_limit?: number
          p_token: string
        }
        Returns: Json
      }
      has_permission:
        | { Args: { p_permission: string }; Returns: boolean }
        | {
            Args: { p_company_id: string; p_permission: string }
            Returns: boolean
          }
      import_legacy_sale_invoices: {
        Args: { p_branch_id: string; p_company_id: string; p_rows: Json }
        Returns: Json
      }
      import_legacy_sales_2020_2022_safe: {
        Args: {
          p_branch_id: string
          p_company_id: string
          p_execute?: boolean
          p_rows: Json
          p_source_file_hash: string
          p_user_id: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      import_legacy_sales_invoices_only_2020_2022: {
        Args: {
          p_branch_id: string
          p_company_id: string
          p_execute?: boolean
          p_rows: Json
          p_source_file_hash: string
          p_user_id: string
        }
        Returns: Json
      }
      incentive_actor: { Args: { p_company_id: string }; Returns: string }
      incentive_apply_adjustment: {
        Args: {
          p_adjustment_type: string
          p_amount: number
          p_calculation_id: string
          p_company_id: string
          p_reason: string
        }
        Returns: string
      }
      incentive_approve_invoice_allocation: {
        Args: { p_company_id: string; p_invoice_id: string }
        Returns: undefined
      }
      incentive_assert_period_allows: {
        Args: { p_action: string; p_period_id: string }
        Returns: undefined
      }
      incentive_calculate_period: {
        Args: { p_company_id: string; p_period_id: string }
        Returns: number
      }
      incentive_check_allocation_complete: {
        Args: { p_invoice_id: string }
        Returns: boolean
      }
      incentive_create_assignment: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_effective_from: string
          p_effective_to?: string
          p_plan_id: string
          p_user_id: string
        }
        Returns: string
      }
      incentive_create_engineer_link: {
        Args: {
          p_allocation_pct: number
          p_assignment_type?: string
          p_company_id: string
          p_invoice_id: string
          p_reason?: string
          p_source?: string
          p_user_id: string
        }
        Returns: string
      }
      incentive_create_plan: {
        Args: {
          p_calculation_basis: string
          p_collection_mode?: string
          p_company_id: string
          p_currency_code: string
          p_description?: string
          p_effective_from?: string
          p_effective_to?: string
          p_name: string
          p_tier_currency_code?: string
          p_tier_method?: string
        }
        Returns: string
      }
      incentive_create_rule: {
        Args: {
          p_calculation_method: string
          p_company_id: string
          p_conditions?: Json
          p_fixed_amount?: number
          p_name: string
          p_plan_id: string
          p_priority?: number
          p_rate?: number
          p_rule_type: string
          p_threshold_max?: number
          p_threshold_min?: number
        }
        Returns: string
      }
      incentive_create_target: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency_code: string
          p_period_end: string
          p_period_start: string
          p_period_type?: string
          p_target_owner_id: string
          p_target_owner_type: string
          p_target_scope: string
          p_target_type: string
          p_target_value: number
          p_user_id?: string
        }
        Returns: string
      }
      incentive_deactivate_assignment: {
        Args: { p_assignment_id: string; p_company_id: string }
        Returns: undefined
      }
      incentive_deactivate_target: {
        Args: { p_company_id: string; p_target_id: string }
        Returns: undefined
      }
      incentive_detect_pending_invoices: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: number
      }
      incentive_detect_pending_invoices_system: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      incentive_log_audit: {
        Args: {
          p_action: string
          p_company_id: string
          p_details?: Json
          p_entity: string
          p_entity_id?: string
        }
        Returns: undefined
      }
      incentive_mark_pending_resolved: {
        Args: {
          p_company_id: string
          p_pending_id: string
          p_reason?: string
          p_status: string
        }
        Returns: undefined
      }
      incentive_open_period: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency_code: string
          p_is_test_period?: boolean
          p_period_end: string
          p_period_label: string
          p_period_start: string
        }
        Returns: string
      }
      incentive_period_transition: {
        Args: {
          p_by_permission: string
          p_company_id: string
          p_new_state: string
          p_period_id: string
        }
        Returns: undefined
      }
      incentive_record_payment: {
        Args: {
          p_amount: number
          p_calculation_id: string
          p_company_id: string
          p_currency_code: string
          p_notes?: string
          p_payment_date: string
          p_payment_method: string
          p_reference?: string
          p_user_id: string
        }
        Returns: string
      }
      incentive_revoke_engineer_link: {
        Args: { p_company_id: string; p_link_id: string }
        Returns: undefined
      }
      incentive_update_plan: {
        Args: {
          p_calculation_basis?: string
          p_company_id: string
          p_description?: string
          p_effective_to?: string
          p_name?: string
          p_plan_id: string
          p_status?: string
        }
        Returns: undefined
      }
      incentive_void_calculation: {
        Args: {
          p_calculation_id: string
          p_company_id: string
          p_reason: string
        }
        Returns: undefined
      }
      initialize_product_stock_atomic: {
        Args: {
          p_company_id: string
          p_product_id: string
          p_quantity: number
          p_unit_cost?: number
          p_warehouse_id: string
        }
        Returns: Json
      }
      is_main_branch_or_admin: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_valid_branch: {
        Args: { p_branch_id: string; p_company_id: string }
        Returns: boolean
      }
      log_collection_activity: {
        Args: {
          p_activity_type: string
          p_company_id: string
          p_next_action_date?: string
          p_notes?: string
          p_outcome?: string
          p_party_id: string
          p_priority?: string
          p_subject: string
        }
        Returns: {
          action_id: string
          next_action_id: string
        }[]
      }
      log_cron_backup_event: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      log_debt_reminder_result: {
        Args: {
          p_delivery_status?: string
          p_error?: string
          p_provider_message_id?: string
          p_queue_id: string
          p_success: boolean
        }
        Returns: undefined
      }
      match_smart_import_products: {
        Args: { p_company_id: string; p_items: Json }
        Returns: Json
      }
      match_vin_parts_against_inventory: {
        Args: { p_company_id: string; p_parts: Json }
        Returns: Json
      }
      merge_duplicate_parties: {
        Args: { p_company_id: string; p_source_id: string; p_target_id: string }
        Returns: Json
      }
      merge_sales_invoices_v1: {
        Args: {
          p_combine_duplicate_products?: boolean
          p_exchange_rate?: number
          p_invoice_ids: string[]
          p_notes?: string
          p_target_currency?: string
          p_target_date?: string
        }
        Returns: Json
      }
      migrate_cashbox_balances_atomic: {
        Args: { p_company_id: string }
        Returns: Json
      }
      normalize_ar_text: { Args: { input_text: string }; Returns: string }
      normalize_arabic: { Args: { p_text: string }; Returns: string }
      normalize_oem_v1: { Args: { input_text: string }; Returns: string }
      populate_audit_session_warehouse: {
        Args: { p_session_id: string }
        Returns: Json
      }
      post_due_monthly_rents: {
        Args: { p_force?: boolean; p_target_date?: string }
        Returns: Json
      }
      post_manual_journal: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency_code?: string
          p_date: string
          p_description: string
          p_exchange_rate?: number
          p_idempotency_key?: string
          p_lines: Json
          p_reference_type?: string
          p_user_id: string
        }
        Returns: string
      }
      post_monthly_rent_and_payroll: {
        Args: {
          p_company_id?: string
          p_period_start: string
          p_rent_sar?: number
          p_rent_yer?: number
          p_sal_khader?: number
          p_sal_mohammed_h?: number
          p_sal_mohammed_r?: number
          p_yer_rate?: number
        }
        Returns: Json
      }
      process_sales_return: {
        Args: {
          p_company_id?: string
          p_currency_code?: string
          p_exchange_rate?: number
          p_idempotency_key?: string
          p_invoice_id: string
          p_issue_date?: string
          p_items?: Json
          p_notes?: string
          p_party_id?: string
          p_payment_method?: string
          p_return_reason?: string
          p_status?: string
          p_user_id?: string
        }
        Returns: Json
      }
      process_stock_transfer: {
        Args: { p_transfer_id: string }
        Returns: string
      }
      quick_adjust_stock_batch: {
        Args: { p_company_id: string; p_items: Json; p_notes?: string }
        Returns: Json
      }
      reap_stuck_debt_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      recalculate_all_party_balances: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      recalculate_party_balance: {
        Args: { p_party_id: string }
        Returns: number
      }
      recalculate_party_balance_from_ledger: {
        Args: { p_party_id: string }
        Returns: number
      }
      recalculate_product_stock: {
        Args: { p_product_id: string; p_warehouse_id?: string }
        Returns: undefined
      }
      recalculate_product_stock_for_warehouse: {
        Args: { p_product_id: string; p_warehouse_id: string }
        Returns: undefined
      }
      record_debt_reminder: {
        Args: {
          p_channel?: string
          p_company_id: string
          p_idempotency_key?: string
          p_message_text: string
          p_party_id: string
          p_recipient?: string
          p_related_entity_id?: string
          p_related_entity_type?: string
          p_template_id?: string
        }
        Returns: {
          activity_id: string
          message_log_id: string
        }[]
      }
      record_quick_drawer_expense: {
        Args: {
          p_amount: number
          p_branch_id?: string
          p_company_id: string
          p_currency_code?: string
          p_description: string
          p_exchange_rate?: number
          p_expense_date?: string
          p_idempotency_key?: string
        }
        Returns: Json
      }
      regenerate_supplier_portal_token: {
        Args: { p_party_id: string }
        Returns: string
      }
      release_debt_reminder: {
        Args: { p_cancel?: boolean; p_queue_id: string; p_reason?: string }
        Returns: undefined
      }
      render_debt_template: {
        Args: {
          p_amount: number
          p_body: string
          p_company_name: string
          p_currency: string
          p_customer_name: string
          p_days_overdue: number
          p_due_date: string
          p_signature: string
        }
        Returns: string
      }
      report_account_balances: {
        Args: {
          p_as_of_date?: string
          p_branch_id?: string
          p_company_id: string
        }
        Returns: {
          account_id: string
          balance: number
          foreign_balance: number
          total_credit: number
          total_debit: number
        }[]
      }
      report_balance_sheet: {
        Args: {
          p_as_of_date?: string
          p_branch_id?: string
          p_company_id: string
        }
        Returns: {
          amount: number
          category: string
          type: string
        }[]
      }
      report_balance_sheet_detailed: {
        Args: {
          p_as_of_date?: string
          p_branch_id?: string
          p_company_id: string
        }
        Returns: {
          account_code: string
          account_id: string
          account_name: string
          account_type: string
          balance: number
          total_credit: number
          total_debit: number
        }[]
      }
      report_cash_flow: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_from: string
          p_to: string
        }
        Returns: {
          category: string
          inflow: number
          outflow: number
        }[]
      }
      report_debt_aging: {
        Args: { p_company_id: string }
        Returns: {
          customer_name: string
          days_0_30: number
          days_31_60: number
          days_61_90: number
          days_90_plus: number
          total: number
        }[]
      }
      report_debts: {
        Args: { p_branch_id?: string; p_company_id: string }
        Returns: Json
      }
      report_operational_expenses_detailed: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_from: string
          p_to: string
        }
        Returns: {
          account_code: string
          account_id: string
          account_name: string
          line_count: number
          net_expense: number
          total_credit: number
          total_debit: number
        }[]
      }
      report_profit_loss: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_from?: string
          p_to?: string
        }
        Returns: {
          amount: number
          category: string
          type: string
        }[]
      }
      report_profit_loss_detailed: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_from: string
          p_to: string
        }
        Returns: {
          account_code: string
          account_id: string
          account_name: string
          account_type: string
          balance: number
          is_cogs: boolean
          total_credit: number
          total_debit: number
        }[]
      }
      report_trial_balance: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_from: string
          p_to: string
        }
        Returns: {
          account_code: string
          account_id: string
          account_name: string
          account_type: string
          balance: number
          total_credit: number
          total_debit: number
        }[]
      }
      resolve_vehicle_aliases: {
        Args: { p_make: string; p_model?: string }
        Returns: Json
      }
      resolve_vehicle_from_vin: { Args: { p_vin: string }; Returns: Json }
      respond_stock_transfer_request: {
        Args: {
          p_action: string
          p_approved_quantity?: number
          p_request_id: string
          p_review_notes?: string
          p_user_id?: string
        }
        Returns: undefined
      }
      respond_stock_transfer_requests_batch: {
        Args: {
          p_action: string
          p_batch_id: string
          p_items_approved?: Json
          p_review_notes?: string
          p_user_id?: string
        }
        Returns: undefined
      }
      restore_company_data: {
        Args: { p_company_id: string; p_payload: Json }
        Returns: {
          rows_count: number
          t_name: string
        }[]
      }
      reverse_audit_session: { Args: { p_session_id: string }; Returns: Json }
      reverse_stock_transfer: { Args: { p_transfer_id: string }; Returns: Json }
      rl_commit_purchase_invoice: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_currency: string
          p_due_date?: string
          p_exchange_rate: number
          p_invoice_number?: string
          p_issue_date: string
          p_items: Json
          p_notes?: string
          p_paid_amount?: number
          p_payment_account_id?: string
          p_payment_method: string
          p_supplier_id: string
          p_user_id: string
        }
        Returns: Json
      }
      rl_commit_sales_invoice_v2: {
        Args: {
          p_branch_id?: string
          p_company_id?: string
          p_currency_code?: string
          p_due_date: string
          p_exchange_rate?: number
          p_idempotency_key?: string
          p_invoice_date: string
          p_items: Json
          p_notes?: string
          p_party_id: string
          p_payment_account_id?: string
          p_payment_type?: string
        }
        Returns: Json
      }
      rl_quick_adjust_stock_batch: {
        Args: { p_company_id: string; p_items: Json; p_reason?: string }
        Returns: Json
      }
      rpc_execute_chat_action: {
        Args: { p_action: string; p_message_id: string; p_notes?: string }
        Returns: Json
      }
      rpc_get_channels_with_meta: {
        Args: { p_company_id: string }
        Returns: Json
      }
      rpc_get_or_create_contextual_channel: {
        Args: {
          p_channel_name: string
          p_company_id: string
          p_reference_id: string
          p_reference_type: string
        }
        Returns: string
      }
      rpc_get_or_create_direct_channel: {
        Args: { p_company_id: string; p_target_user_id: string }
        Returns: string
      }
      rpc_mark_channel_read: {
        Args: { p_channel_id: string; p_last_message_id?: string }
        Returns: undefined
      }
      rpc_send_chat_message: {
        Args: {
          p_channel_id: string
          p_client_message_id?: string
          p_content: string
          p_message_type?: string
          p_metadata?: Json
          p_reply_to_id?: string
        }
        Returns: Json
      }
      save_audit_progress: {
        Args: { p_items: Json; p_session_id: string }
        Returns: Json
      }
      save_product_uoms: {
        Args: { p_product_id: string; p_uoms: Json }
        Returns: undefined
      }
      search_by_oem: {
        Args: { p_company_id: string; p_limit?: number; p_search_term: string }
        Returns: {
          brand: string
          match_quality: string
          product_id: string
          product_name: string
          product_name_ar: string
          product_sku: string
          sale_price: number
          source_number: string
          stock_quantity: number
          target_number: string
        }[]
      }
      search_cached_parts: {
        Args: { p_normalized_number: string; p_provider: string }
        Returns: {
          cached_at: string
          description: string
          display_number: string
          manufacturer: string
          manufacturer_id: number
          normalized_number: string
        }[]
      }
      search_cached_xrefs: {
        Args: { p_provider: string; p_source_number: string }
        Returns: {
          confidence: number
          evidence: string
          match_quality: string
          target_brand: string
          target_number: string
        }[]
      }
      search_inventory: {
        Args: { p_company_id: string; p_term: string }
        Returns: {
          alternative_numbers: string
          barcode: string
          brand: string
          category_name: string
          cost_price: number
          id: string
          image_url: string
          location: string
          name_ar: string
          part_number: string
          sale_price: number
          search_score: number
          size: string
          sku: string
          status: string
          stock_quantity: number
        }[]
      }
      search_inventory_paginated: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_is_core?: boolean
          p_limit: number
          p_offset: number
          p_sort_dir: string
          p_sort_key: string
          p_term: string
        }
        Returns: {
          alternative_numbers: string
          barcode: string
          brand: string
          category: Json
          category_id: string
          company_id: string
          created_at: string
          description: string
          id: string
          image_url: string
          is_core: boolean
          min_stock_level: number
          name_ar: string
          part_number: string
          purchase_price: number
          sale_price: number
          size: string
          sku: string
          status: string
          stock: Json
          total_count: number
          unit: string
          updated_at: string
        }[]
      }
      search_invoices_advanced: {
        Args: {
          p_branch_id?: string
          p_company_id: string
          p_date_from?: string
          p_date_to?: string
          p_limit?: number
          p_offset?: number
          p_payment_method?: string
          p_query?: string
          p_status?: string
          p_type?: string
        }
        Returns: {
          company_id: string
          currency_code: string
          exchange_rate: number
          id: string
          invoice_number: string
          issue_date: string
          item_count: number
          matched_items: Json
          notes: string
          party_id: string
          party_name: string
          party_phone: string
          payment_method: string
          reference_invoice_id: string
          status: string
          total_amount: number
          total_document_amount: number
          total_matching_count: number
          type: string
        }[]
      }
      search_parties: {
        Args: {
          p_company_id: string
          p_limit?: number
          p_query: string
          p_type?: string
        }
        Returns: {
          balance: number
          category_id: string
          category_name: string
          email: string
          id: string
          name: string
          phone: string
          status: string
          tax_number: string
          type: string
        }[]
      }
      security_alert: {
        Args: {
          p_alert_type: string
          p_company_id: string
          p_details?: Json
          p_severity: string
          p_user_id: string
        }
        Returns: number
      }
      seed_default_debt_cadence: {
        Args: { p_company_id: string }
        Returns: number
      }
      seed_default_debt_templates: {
        Args: { p_company_id: string }
        Returns: number
      }
      seed_sub_cashboxes_atomic: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      seed_yemeni_exchanges_atomic: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      set_member_permissions: {
        Args: {
          p_company_id: string
          p_granted_permissions: string[]
          p_revoked_permissions?: string[]
          p_target_user_id: string
        }
        Returns: Json
      }
      set_sales_requisition_status: {
        Args: { p_pr_id: string; p_status: string }
        Returns: Json
      }
      soft_delete_account_guarded: {
        Args: { p_account_id: string; p_company_id: string }
        Returns: Json
      }
      storage_path_company_id: { Args: { p_name: string }; Returns: string }
      submit_supplier_portal_quotation: {
        Args: { p_payload: Json; p_token: string }
        Returns: Json
      }
      submit_vendor_quotation_revision: {
        Args: {
          p_company_id: string
          p_currency: string
          p_discount: number
          p_items: Json
          p_lead_time_days?: number
          p_notes?: string
          p_quotation_id: string
          p_subtotal: number
          p_tax: number
          p_terms?: string
          p_total: number
          p_validity_date?: string
          p_warranty_days?: number
        }
        Returns: Json
      }
      sync_product_search_numbers: {
        Args: { p_product_id: string }
        Returns: undefined
      }
      test_active_accounts: { Args: { p_company_id: string }; Returns: Json }
      test_dyn: { Args: Record<PropertyKey, never>; Returns: undefined }
      test_func: { Args: Record<PropertyKey, never>; Returns: number }
      toggle_company_status: {
        Args: { p_company_id: string; p_is_active: boolean; p_status: string }
        Returns: boolean
      }
      toggle_super_admin: {
        Args: { p_make_super_admin: boolean; p_target_user_id: string }
        Returns: boolean
      }
      update_interbranch_fulfillment_status: {
        Args: { p_notes?: string; p_order_id: string; p_status: string }
        Returns: Json
      }
      update_purchase_invoice_v2: {
        Args: {
          p_branch_id?: string
          p_currency_code?: string
          p_due_date?: string
          p_exchange_rate?: number
          p_invoice_date: string
          p_invoice_id: string
          p_items?: Json
          p_notes?: string
          p_paid_amount?: number
          p_party_id: string
          p_payment_account_id?: string
          p_payment_type?: string
        }
        Returns: Json
      }
      update_sales_invoice_v2: {
        Args: {
          p_branch_id?: string
          p_currency_code?: string
          p_due_date?: string
          p_exchange_rate?: number
          p_invoice_date?: string
          p_invoice_id: string
          p_items?: Json
          p_notes?: string
          p_paid_amount?: number
          p_party_id?: string
          p_payment_account_id?: string
          p_payment_type?: string
        }
        Returns: Json
      }
      upsert_branch_edge_heartbeat: {
        Args: {
          p_branch_code: string
          p_branch_id: string
          p_company_id: string
          p_payload?: Json
        }
        Returns: Json
      }
      upsert_party_opening_balance_v1: {
        Args: {
          p_amount: number
          p_branch_id?: string
          p_company_id: string
          p_currency_code?: string
          p_direction?: string
          p_entry_date?: string
          p_notes?: string
          p_party_id: string
        }
        Returns: Json
      }
      user_can_access_branch: {
        Args: { p_branch_id: string; p_company_id: string }
        Returns: boolean
      }
      user_can_manage_debts:
        | { Args: Record<PropertyKey, never>; Returns: boolean }
        | { Args: { p_company_id: string }; Returns: boolean }
      user_has_company_access: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      user_is_admin_or_manager:
        | { Args: Record<PropertyKey, never>; Returns: boolean }
        | { Args: { p_company_id: string }; Returns: boolean }
      validate_data_integrity: {
        Args: { p_company_id: string }
        Returns: {
          check_name: string
          details: string
          status: string
        }[]
      }
      validate_journal_entry_balance: {
        Args: { p_journal_entry_id: string }
        Returns: boolean
      }
      verify_company_access: { Args: { p_company_id: string }; Returns: string }
      void_bond: { Args: { p_payment_id: string }; Returns: undefined }
      void_expense: { Args: { p_expense_id: string }; Returns: Json }
      void_invoice: { Args: { p_invoice_id: string }; Returns: Json }
      close_cashier_shift: {
        Args: { p_counted_cash: Json; p_notes?: string | null; p_shift_id: string }
        Returns: Json
      }
      decide_approval_request: {
        Args: { p_decision: string; p_decision_notes?: string | null; p_request_id: string }
        Returns: Database["public"]["Tables"]["approval_requests"]["Row"]
      }
      fn_run_accounting_watchdog: {
        Args: { p_company_id: string; p_trigger_source?: string }
        Returns: Database["public"]["Tables"]["accounting_watchdog_runs"]["Row"]
      }
      get_shift_live_summary: {
        Args: { p_shift_id: string }
        Returns: Json
      }
      get_sync_dead_letter_queue: {
        Args: {
          p_company_id: string
          p_include_resolved?: boolean
          p_limit?: number
        }
        Returns: {
          attempts: number
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          last_error: string | null
          outbox_id: string | null
          resolved: boolean
          resolved_at: string | null
        }[]
      }
      resolve_sync_dead_letter: {
        Args: {
          p_company_id: string
          p_dead_letter_id: number
        }
        Returns: boolean
      }
      open_cashier_shift: {
        Args: {
          p_branch_id: string
          p_company_id: string
          p_notes?: string | null
          p_opening_floats?: Json
        }
        Returns: Database["public"]["Tables"]["cashier_shifts"]["Row"]
      }
      submit_approval_request: {
        Args: {
          p_amount?: number | null
          p_branch_id?: string | null
          p_company_id: string
          p_currency_code?: string
          p_entity_id?: string | null
          p_entity_type: string
          p_payload?: Json
          p_reason?: string | null
          p_rule_code: string
          p_title: string
        }
        Returns: Database["public"]["Tables"]["approval_requests"]["Row"]
      }
      update_approval_rule: {
        Args: {
          p_is_enabled: boolean
          p_rule_id: string
          p_threshold_amount?: number | null
          p_threshold_percent?: number | null
        }
        Returns: Database["public"]["Tables"]["approval_rules"]["Row"]
      }
      your_function_name: { Args: Record<PropertyKey, never>; Returns: string }
    }
    Enums: {
      fin_account_type: "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE"
      fin_journal_status: "DRAFT" | "POSTED" | "REVERSED"
      inv_audit_status: "DRAFT" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"
      inv_movement_status: "DRAFT" | "POSTED" | "CANCELLED"
      inv_movement_type: "RECEIPT" | "ISSUE" | "TRANSFER" | "ADJUSTMENT"
      invoice_status_enum:
        | "draft"
        | "confirmed"
        | "paid"
        | "partially_paid"
        | "cancelled"
        | "void"
      party_type_enum: "customer" | "supplier" | "both"
      payment_status_enum: "draft" | "posted" | "void"
      product_status_enum: "active" | "inactive" | "discontinued"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      fin_account_type: ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"],
      fin_journal_status: ["DRAFT", "POSTED", "REVERSED"],
      inv_audit_status: ["DRAFT", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
      inv_movement_status: ["DRAFT", "POSTED", "CANCELLED"],
      inv_movement_type: ["RECEIPT", "ISSUE", "TRANSFER", "ADJUSTMENT"],
      invoice_status_enum: [
        "draft",
        "confirmed",
        "paid",
        "partially_paid",
        "cancelled",
        "void",
      ],
      party_type_enum: ["customer", "supplier", "both"],
      payment_status_enum: ["draft", "posted", "void"],
      product_status_enum: ["active", "inactive", "discontinued"],
    },
  },
} as const
