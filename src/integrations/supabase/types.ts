export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string;
          at: string;
          entity: string;
          entity_id: string | null;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          org_id: string;
          summary: string | null;
          user_id: string | null;
          user_name: string | null;
        };
        Insert: {
          action: string;
          at?: string;
          entity: string;
          entity_id?: string | null;
          id?: number;
          new_data?: Json | null;
          old_data?: Json | null;
          org_id: string;
          summary?: string | null;
          user_id?: string | null;
          user_name?: string | null;
        };
        Update: {
          action?: string;
          at?: string;
          entity?: string;
          entity_id?: string | null;
          id?: number;
          new_data?: Json | null;
          old_data?: Json | null;
          org_id?: string;
          summary?: string | null;
          user_id?: string | null;
          user_name?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      org_settings: {
        Row: {
          address: string | null;
          approve_dpr: boolean;
          approve_mr: boolean;
          approve_payment: boolean;
          approve_po: boolean;
          email: string | null;
          full_day_hours: number;
          gstin: string | null;
          half_day_hours: number;
          idle_minutes: number;
          logo_path: string | null;
          org_id: string;
          ot_rate: number;
          phone: string | null;
          created_at: string;
          created_by: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          address?: string | null;
          approve_dpr?: boolean;
          approve_mr?: boolean;
          approve_payment?: boolean;
          approve_po?: boolean;
          email?: string | null;
          full_day_hours?: number;
          gstin?: string | null;
          half_day_hours?: number;
          idle_minutes?: number;
          logo_path?: string | null;
          org_id: string;
          ot_rate?: number;
          phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          address?: string | null;
          approve_dpr?: boolean;
          approve_mr?: boolean;
          approve_payment?: boolean;
          approve_po?: boolean;
          email?: string | null;
          full_day_hours?: number;
          gstin?: string | null;
          half_day_hours?: number;
          idle_minutes?: number;
          logo_path?: string | null;
          org_id?: string;
          ot_rate?: number;
          phone?: string | null;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "org_settings_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          id: string;
          name: string;
          org_code: string;
          owner_user_id: string | null;
          plan: string;
          status: string;
          created_at: string;
          created_by: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          org_code: string;
          owner_user_id?: string | null;
          plan?: string;
          status?: string;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          org_code?: string;
          owner_user_id?: string | null;
          plan?: string;
          status?: string;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      platform_admins: {
        Row: {
          created_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          all_projects: boolean;
          email: string | null;
          full_name: string;
          id: string;
          is_active: boolean;
          last_login_at: string | null;
          login_name: string;
          org_id: string;
          phone: string | null;
          role_id: string;
          created_at: string;
          created_by: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          all_projects?: boolean;
          email?: string | null;
          full_name: string;
          id: string;
          is_active?: boolean;
          last_login_at?: string | null;
          login_name: string;
          org_id: string;
          phone?: string | null;
          role_id: string;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          all_projects?: boolean;
          email?: string | null;
          full_name?: string;
          id?: string;
          is_active?: boolean;
          last_login_at?: string | null;
          login_name?: string;
          org_id?: string;
          phone?: string | null;
          role_id?: string;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_role_id_org_id_fkey";
            columns: ["role_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      project_members: {
        Row: {
          created_at: string;
          created_by: string | null;
          org_id: string;
          project_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          org_id?: string;
          project_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          org_id?: string;
          project_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_org_id_fkey";
            columns: ["project_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "project_members_user_id_org_id_fkey";
            columns: ["user_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      projects: {
        Row: {
          client: string | null;
          code: string | null;
          contract_value: number | null;
          end_date: string | null;
          engineer_name: string | null;
          id: string;
          location: string | null;
          name: string;
          org_id: string;
          pm_name: string | null;
          start_date: string | null;
          status: string;
          created_at: string;
          created_by: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          client?: string | null;
          code?: string | null;
          contract_value?: number | null;
          end_date?: string | null;
          engineer_name?: string | null;
          id?: string;
          location?: string | null;
          name: string;
          org_id?: string;
          pm_name?: string | null;
          start_date?: string | null;
          status?: string;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          client?: string | null;
          code?: string | null;
          contract_value?: number | null;
          end_date?: string | null;
          engineer_name?: string | null;
          id?: string;
          location?: string | null;
          name?: string;
          org_id?: string;
          pm_name?: string | null;
          start_date?: string | null;
          status?: string;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "projects_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      roles: {
        Row: {
          description: string | null;
          id: string;
          is_locked: boolean;
          key: string;
          name: string;
          org_id: string;
          permissions: Json;
          created_at: string;
          created_by: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          description?: string | null;
          id?: string;
          is_locked?: boolean;
          key: string;
          name: string;
          org_id?: string;
          permissions?: Json;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          description?: string | null;
          id?: string;
          is_locked?: boolean;
          key?: string;
          name?: string;
          org_id?: string;
          permissions?: Json;
          created_at?: string;
          created_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "roles_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      can_access_project: { Args: { p_project_id: string }; Returns: boolean };
      create_organization: {
        Args: {
          p_full_name: string;
          p_login_name: string;
          p_org_code: string;
          p_org_name: string;
        };
        Returns: string;
      };
      current_org_id: { Args: never; Returns: string };
      get_my_context: { Args: never; Returns: Json };
      has_perm: { Args: { p_action: string; p_module: string }; Returns: boolean };
      is_org_admin: { Args: never; Returns: boolean };
      is_org_code_available: { Args: { p_code: string }; Returns: boolean };
      is_platform_admin: { Args: never; Returns: boolean };
      is_reserved_org_code: { Args: { p_code: string }; Returns: boolean };
      is_valid_permissions: { Args: { p: Json }; Returns: boolean };
      module_actions: { Args: never; Returns: Json };
      normalize_org_code: { Args: { p_code: string }; Returns: string };
      record_login: { Args: never; Returns: undefined };
      set_user_projects: {
        Args: { p_project_ids: string[]; p_user_id: string };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
