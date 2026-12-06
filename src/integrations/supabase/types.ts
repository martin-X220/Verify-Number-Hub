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
      admin_ledger: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          id: string
          order_id: string | null
          reference: string
          type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          id?: string
          order_id?: string | null
          reference: string
          type: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          id?: string
          order_id?: string | null
          reference?: string
          type?: string
        }
        Relationships: []
      }
      bank_accounts: {
        Row: {
          account_name: string
          account_number: string
          bank_code: string
          bank_name: string
          user_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          account_name: string
          account_number: string
          bank_code: string
          bank_name: string
          user_id: string
          verified_at?: string
        }
        Update: {
          account_name?: string
          account_number?: string
          bank_code?: string
          bank_name?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      deposit_intents: {
        Row: {
          amount_minor: number
          created_at: string
          credited_at: string | null
          currency: string
          reference: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          created_at?: string
          credited_at?: string | null
          currency?: string
          reference: string
          status?: string
          user_id: string
        }
        Update: {
          amount_minor?: number
          created_at?: string
          credited_at?: string | null
          currency?: string
          reference?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      fivesim_countries: {
        Row: {
          country_code: string
          created_at: string
          dial: string | null
          display_name: string
          flag_emoji: string | null
          hidden: boolean
          id: string
          is_active: boolean
          iso_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country_code: string
          created_at?: string
          dial?: string | null
          display_name: string
          flag_emoji?: string | null
          hidden?: boolean
          id?: string
          is_active?: boolean
          iso_code?: string | null
          updated_at?: string
        }
        Update: {
          country_code?: string
          created_at?: string
          dial?: string | null
          display_name?: string
          flag_emoji?: string | null
          hidden?: boolean
          id?: string
          is_active?: boolean
          iso_code?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      fivesim_prices: {
        Row: {
          country_code: string
          id: string
          is_available: boolean
          operator: string
          price_5sim: number
          price_naira: number
          price_override: number | null
          service_code: string
          sms_count: number | null
          stock_count: number | null
          success_rate: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country_code: string
          id?: string
          is_available?: boolean
          operator: string
          price_5sim: number
          price_naira: number
          price_override?: number | null
          service_code: string
          sms_count?: number | null
          stock_count?: number | null
          success_rate?: number | null
          updated_at?: string
        }
        Update: {
          country_code?: string
          id?: string
          is_available?: boolean
          operator?: string
          price_5sim?: number
          price_naira?: number
          price_override?: number | null
          service_code?: string
          sms_count?: number | null
          stock_count?: number | null
          success_rate?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      fivesim_services: {
        Row: {
          category: string | null
          created_at: string
          display_name: string
          hidden: boolean
          icon_url: string | null
          id: string
          is_active: boolean
          service_code: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          display_name: string
          hidden?: boolean
          icon_url?: string | null
          id?: string
          is_active?: boolean
          service_code: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          display_name?: string
          hidden?: boolean
          icon_url?: string | null
          id?: string
          is_active?: boolean
          service_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      fivesim_sync_runs: {
        Row: {
          completed_at: string
          countries_count: number
          id: string
          prices_count: number
          services_count: number
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          countries_count: number
          id?: string
          prices_count: number
          services_count: number
        }
        Update: {
          completed_at?: string
          countries_count?: number
          id?: string
          prices_count?: number
          services_count?: number
        }
        Relationships: []
      }
      fivesim_sync_state: {
        Row: {
          catalog_synced_at: string | null
          cursor: number
          id: number
          last_error: string | null
          locked_until: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          catalog_synced_at?: string | null
          cursor?: number
          id?: number
          last_error?: string | null
          locked_until?: string | null
          updated_at?: string
        }
        Update: {
          catalog_synced_at?: string | null
          cursor?: number
          id?: number
          last_error?: string | null
          locked_until?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      numbers_inventory: {
        Row: {
          country_code: string
          created_at: string
          id: string
          locked_at: string | null
          locked_by_user_id: string | null
          phone_number: string
          platform: string
          price: number
          purchased_at: string | null
          sold_to_user_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          country_code: string
          created_at?: string
          id?: string
          locked_at?: string | null
          locked_by_user_id?: string | null
          phone_number: string
          platform: string
          price: number
          purchased_at?: string | null
          sold_to_user_id?: string | null
          status?: string
        }
        Update: {
          country_code?: string
          created_at?: string
          id?: string
          locked_at?: string | null
          locked_by_user_id?: string | null
          phone_number?: string
          platform?: string
          price?: number
          purchased_at?: string | null
          sold_to_user_id?: string | null
          status?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          amount_paid: number
          country_code: string
          created_at: string
          expires_at: string
          id: string
          number_inventory_id: string | null
          otp_code: string | null
          phone_number: string
          platform: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paid: number
          country_code: string
          created_at?: string
          expires_at?: string
          id?: string
          number_inventory_id?: string | null
          otp_code?: string | null
          phone_number: string
          platform: string
          status?: string
          user_id: string
        }
        Update: {
          amount_paid?: number
          country_code?: string
          created_at?: string
          expires_at?: string
          id?: string
          number_inventory_id?: string | null
          otp_code?: string | null
          phone_number?: string
          platform?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_number_inventory_id_fkey"
            columns: ["number_inventory_id"]
            isOneToOne: false
            referencedRelation: "numbers_inventory"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_balances: {
        Row: {
          amount: number
          key: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          key: string
        }
        Update: {
          amount?: number
          key?: string
        }
        Relationships: []
      }
      price_cache: {
        Row: {
          cache_key: string
          data: Json | null
          refresh_until: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          data?: Json | null
          refresh_until?: string | null
          updated_at?: string | null
        }
        Update: {
          cache_key?: string
          data?: Json | null
          refresh_until?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      price_overrides: {
        Row: {
          offer_id: string
          sell_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          offer_id: string
          sell_price: number
          updated_at?: string
        }
        Update: {
          offer_id?: string
          sell_price?: number
          updated_at?: string
        }
        Relationships: []
      }
      pricing_config: {
        Row: {
          exchange_rate: number
          id: number
          markup_fixed: number
          markup_percent: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          exchange_rate?: number
          id?: number
          markup_fixed?: number
          markup_percent?: number
          updated_at?: string
        }
        Update: {
          exchange_rate?: number
          id?: number
          markup_fixed?: number
          markup_percent?: number
          updated_at?: string
        }
        Relationships: []
      }
      pricing_tiers: {
        Row: {
          created_at: string
          id: string
          max_cost: number | null
          min_cost: number
          sell_price: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_cost?: number | null
          min_cost: number
          sell_price?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          max_cost?: number | null
          min_cost?: number
          sell_price?: number | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          accepted_rules_version: number | null
          created_at: string
          email: string | null
          full_name: string | null
          has_accepted_rules: boolean
          id: string
          notifications_enabled: boolean
          phone: string | null
          rules_accepted_at: string | null
          support_seen_at: string | null
          suspended: boolean
          wallet_balance: number
        }
        ComputedFields: never
        Insert: {
          accepted_rules_version?: number | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          has_accepted_rules?: boolean
          id: string
          notifications_enabled?: boolean
          phone?: string | null
          rules_accepted_at?: string | null
          support_seen_at?: string | null
          suspended?: boolean
          wallet_balance?: number
        }
        Update: {
          accepted_rules_version?: number | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          has_accepted_rules?: boolean
          id?: string
          notifications_enabled?: boolean
          phone?: string | null
          rules_accepted_at?: string | null
          support_seen_at?: string | null
          suspended?: boolean
          wallet_balance?: number
        }
        Relationships: []
      }
      purchase_attempts: {
        Row: {
          amount: number | null
          country: string
          created_at: string
          error: string | null
          id: string
          service: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          country: string
          created_at?: string
          error?: string | null
          id?: string
          service: string
          status: string
          user_id: string
        }
        Update: {
          amount?: number | null
          country?: string
          created_at?: string
          error?: string | null
          id?: string
          service?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      supplier_purchases: {
        Row: {
          country_code: string
          created_at: string
          id: string
          order_id: string | null
          price_naira: number
          product: string | null
          provider: string
          provider_request_id: string | null
          service: string
          status: string
          supplier_cost: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          country_code: string
          created_at?: string
          id?: string
          order_id?: string | null
          price_naira: number
          product?: string | null
          provider?: string
          provider_request_id?: string | null
          service: string
          status?: string
          supplier_cost?: number | null
          user_id: string
        }
        Update: {
          country_code?: string
          created_at?: string
          id?: string
          order_id?: string | null
          price_naira?: number
          product?: string | null
          provider?: string
          provider_request_id?: string | null
          service?: string
          status?: string
          supplier_cost?: number | null
          user_id?: string
        }
        Relationships: []
      }
      support_broadcasts: {
        Row: {
          created_by: string
          day: string
          sent_count: number
        }
        ComputedFields: never
        Insert: {
          created_by: string
          day?: string
          sent_count: number
        }
        Update: {
          created_by?: string
          day?: string
          sent_count?: number
        }
        Relationships: []
      }
      support_chats: {
        Row: {
          created_at: string
          id: string
          message: string
          read_at: string | null
          sender: string
          sender_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          read_at?: string | null
          sender: string
          sender_name?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          read_at?: string | null
          sender?: string
          sender_name?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          is_active: boolean
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          is_active?: boolean
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      wallet_transactions: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          id: string
          reference: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          id?: string
          reference: string
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          id?: string
          reference?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      withdrawals: {
        Row: {
          account_name: string
          account_number: string
          amount: number
          bank_code: string | null
          bank_name: string
          id: string
          payout_error: string | null
          payout_status: string | null
          requested_at: string
          status: string
          transfer_reference: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_name: string
          account_number: string
          amount: number
          bank_code?: string | null
          bank_name: string
          id?: string
          payout_error?: string | null
          payout_status?: string | null
          requested_at?: string
          status?: string
          transfer_reference?: string | null
          user_id: string
        }
        Update: {
          account_name?: string
          account_number?: string
          amount?: number
          bank_code?: string | null
          bank_name?: string
          id?: string
          payout_error?: string | null
          payout_status?: string | null
          requested_at?: string
          status?: string
          transfer_reference?: string | null
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _admin_ledger_post: {
        Args: {
          _amount: number
          _order: string
          _reference: string
          _type: string
        }
        Returns: undefined
      }
      _refund_order: { Args: { _order_id: string }; Returns: undefined }
      accept_rules: { Args: { _version: number }; Returns: undefined }
      admin_balance_breakdown: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_broadcast_failed: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      admin_ledger_withdrawal: {
        Args: { _amount: number; _reference: string; _reverse: boolean }
        Returns: undefined
      }
      admin_list_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          full_name: string
          id: string
          numbers_owned: number
          phone: string
          suspended: boolean
          wallet_balance: number
        }[]
      }
      admin_outreach_users: {
        Args: { _filter?: string; _offset?: number; _search?: string }
        Returns: {
          email: string
          has_messages: boolean
          last_amount: number
          last_country: string
          last_purchase: string
          last_service: string
          last_status: string
          name: string
          needs_reply: boolean
          online: boolean
          total_spent: number
          unread: number
          user_id: string
        }[]
      }
      admin_refund_order: { Args: { _order_id: string }; Returns: undefined }
      admin_review_withdrawal: {
        Args: { _approve: boolean; _id: string }
        Returns: undefined
      }
      admin_set_otp: {
        Args: { _order_id: string; _otp: string }
        Returns: undefined
      }
      admin_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_support_inbox: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          last_at: string
          last_message: string
          last_sender: string
          name: string
          user_id: string
        }[]
      }
      buy_number: { Args: { _number_id: string }; Returns: string }
      cancel_order: { Args: { _order_id: string }; Returns: undefined }
      claim_price_refresh: { Args: { _key: string }; Returns: boolean }
      complete_order: { Args: { _order_id: string }; Returns: undefined }
      credit_deposit: {
        Args: { _amount: number; _reference: string; _user_id: string }
        Returns: boolean
      }
      current_rules_version: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fail_withdrawal_payout: {
        Args: { _error: string; _id: string }
        Returns: boolean
      }
      fivesim_match_countries: { Args: { _q: string }; Returns: string[] }
      fivesim_sync_claim: { Args: Record<PropertyKey, never>; Returns: Json }
      fivesim_sync_countries: { Args: { _rows: Json }; Returns: number }
      fivesim_sync_prices: {
        Args: { _all_services: string[]; _country: string; _rows: Json }
        Returns: number
      }
      fivesim_sync_progress: {
        Args: {
          _catalog_done: boolean
          _cursor: number
          _done: boolean
          _error: string
        }
        Returns: undefined
      }
      fivesim_sync_services: { Args: { _rows: Json }; Returns: number }
      fulfill_supplier_purchase: {
        Args: { _id: string; _phone: string; _request: string }
        Returns: string
      }
      get_public_price: {
        Args: { country: string; service: string }
        Returns: {
          is_available: boolean
          price_naira: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_fivesim_catalog: {
        Args: { _catalog: Json; _countries: Json }
        Returns: Json
      }
      list_available_numbers: {
        Args: { _country?: string; _platform?: string }
        Returns: {
          country_code: string
          id: string
          masked_number: string
          platform: string
          price: number
        }[]
      }
      mark_support_read: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      price_for_cost: { Args: { _cost: number }; Returns: number }
      refund_supplier_purchase: { Args: { _id: string }; Returns: boolean }
      release_stale_locks: { Args: Record<PropertyKey, never>; Returns: number }
      request_verified_withdrawal: {
        Args: { _amount: number }
        Returns: string
      }
      request_withdrawal: {
        Args: { _acct: string; _amount: number; _bank: string; _name: string }
        Returns: string
      }
      reserve_catalog_purchase: {
        Args: { _country: string; _service: string; _user: string }
        Returns: Json
      }
      reserve_supplier_purchase: {
        Args: {
          _cost_ngn: number
          _country: string
          _product: string
          _service: string
          _user: string
        }
        Returns: string
      }
      settle_paystack_deposit: {
        Args: {
          _amount_minor: number
          _currency: string
          _reference: string
          _user_id: string
        }
        Returns: boolean
      }
      store_catalog: {
        Args: {
          _country?: string
          _limit?: number
          _offset?: number
          _search?: string
          _service?: string
        }
        Returns: {
          country_code: string
          country_name: string
          dial: string
          iso_code: string
          price: number
          service_code: string
          service_name: string
          stock_count: number
          success_rate: number
          total: number
        }[]
      }
      store_filters: { Args: Record<PropertyKey, never>; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "user"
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
      app_role: ["admin", "user"],
    },
  },
} as const
