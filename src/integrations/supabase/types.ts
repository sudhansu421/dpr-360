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
          time_zone: string;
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
          time_zone?: string;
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
          time_zone?: string;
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
          worker_id: string | null;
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
          worker_id?: string | null;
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
          worker_id?: string | null;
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
      approval_history: {
        Row: {
          action: string;
          at: string;
          by_name: string | null;
          by_user: string | null;
          entity: string;
          entity_id: string;
          id: number;
          note: string | null;
          org_id: string;
        };
        Insert: {
          action: string;
          at?: string;
          by_name?: string | null;
          by_user?: string | null;
          entity: string;
          entity_id: string;
          id?: number;
          note?: string | null;
          org_id: string;
        };
        Update: {
          action?: string;
          at?: string;
          by_name?: string | null;
          by_user?: string | null;
          entity?: string;
          entity_id?: string;
          id?: number;
          note?: string | null;
          org_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approval_history_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          in_at: string;
          in_lat: number | null;
          in_lng: number | null;
          note: string | null;
          org_id: string;
          out_at: string | null;
          out_lat: number | null;
          out_lng: number | null;
          project_id: string;
          self_marked: boolean;
          updated_at: string;
          updated_by: string | null;
          work_date: string;
          worker_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          in_at: string;
          in_lat?: number | null;
          in_lng?: number | null;
          note?: string | null;
          org_id?: string;
          out_at?: string | null;
          out_lat?: number | null;
          out_lng?: number | null;
          project_id: string;
          self_marked?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          work_date: string;
          worker_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          in_at?: string;
          in_lat?: number | null;
          in_lng?: number | null;
          note?: string | null;
          org_id?: string;
          out_at?: string | null;
          out_lat?: number | null;
          out_lng?: number | null;
          project_id?: string;
          self_marked?: boolean;
          updated_at?: string;
          updated_by?: string | null;
          work_date?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_project_id_org_id_fkey";
            columns: ["project_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "org_id"];
          },
          {
            foreignKeyName: "attendance_worker_id_project_id_fkey";
            columns: ["worker_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "workers";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      cost_codes: {
        Row: {
          budget: number | null;
          code: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          org_id: string;
          project_id: string;
          qty: number;
          rate: number;
          sort: number;
          unit: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          budget?: number | null;
          code: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          org_id?: string;
          project_id: string;
          qty?: number;
          rate?: number;
          sort?: number;
          unit: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          budget?: number | null;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          org_id?: string;
          project_id?: string;
          qty?: number;
          rate?: number;
          sort?: number;
          unit?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cost_codes_project_id_org_id_fkey";
            columns: ["project_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      dpr_items: {
        Row: {
          cost_code_id: string;
          dpr_id: string;
          id: string;
          labour_nos: number | null;
          location: string | null;
          org_id: string;
          project_id: string;
          qty: number;
          remarks: string | null;
          sort: number;
        };
        Insert: {
          cost_code_id: string;
          dpr_id: string;
          id?: string;
          labour_nos?: number | null;
          location?: string | null;
          org_id: string;
          project_id: string;
          qty: number;
          remarks?: string | null;
          sort?: number;
        };
        Update: {
          cost_code_id?: string;
          dpr_id?: string;
          id?: string;
          labour_nos?: number | null;
          location?: string | null;
          org_id?: string;
          project_id?: string;
          qty?: number;
          remarks?: string | null;
          sort?: number;
        };
        Relationships: [
          {
            foreignKeyName: "dpr_items_cost_code_id_project_id_fkey";
            columns: ["cost_code_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "cost_codes";
            referencedColumns: ["id", "project_id"];
          },
          {
            foreignKeyName: "dpr_items_dpr_id_project_id_fkey";
            columns: ["dpr_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "dprs";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      dpr_photos: {
        Row: {
          caption: string | null;
          created_at: string;
          created_by: string | null;
          dpr_id: string;
          id: string;
          lat: number | null;
          lng: number | null;
          org_id: string;
          project_id: string;
          storage_path: string;
          taken_at: string | null;
        };
        Insert: {
          caption?: string | null;
          created_at?: string;
          created_by?: string | null;
          dpr_id: string;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          org_id?: string;
          project_id: string;
          storage_path: string;
          taken_at?: string | null;
        };
        Update: {
          caption?: string | null;
          created_at?: string;
          created_by?: string | null;
          dpr_id?: string;
          id?: string;
          lat?: number | null;
          lng?: number | null;
          org_id?: string;
          project_id?: string;
          storage_path?: string;
          taken_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "dpr_photos_dpr_id_project_id_fkey";
            columns: ["dpr_id", "project_id"];
            isOneToOne: false;
            referencedRelation: "dprs";
            referencedColumns: ["id", "project_id"];
          },
        ];
      };
      dprs: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          created_by: string | null;
          hindrance: string | null;
          id: string;
          org_id: string;
          plan_tomorrow: string | null;
          prepared_by: string | null;
          project_id: string;
          report_date: string;
          safety: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          visitors: string | null;
          weather: string;
        };
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          hindrance?: string | null;
          id?: string;
          org_id?: string;
          plan_tomorrow?: string | null;
          prepared_by?: string | null;
          project_id: string;
          report_date: string;
          safety?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          visitors?: string | null;
          weather?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          hindrance?: string | null;
          id?: string;
          org_id?: string;
          plan_tomorrow?: string | null;
          prepared_by?: string | null;
          project_id?: string;
          report_date?: string;
          safety?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          visitors?: string | null;
          weather?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dprs_project_id_org_id_fkey";
            columns: ["project_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
      workers: {
        Row: {
          contractor_name: string | null;
          created_at: string;
          created_by: string | null;
          daily_wage: number;
          id: string;
          id_ref: string | null;
          is_active: boolean;
          name: string;
          org_id: string;
          phone: string | null;
          project_id: string;
          trade: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          contractor_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          daily_wage?: number;
          id?: string;
          id_ref?: string | null;
          is_active?: boolean;
          name: string;
          org_id?: string;
          phone?: string | null;
          project_id: string;
          trade?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          contractor_name?: string | null;
          created_at?: string;
          created_by?: string | null;
          daily_wage?: number;
          id?: string;
          id_ref?: string | null;
          is_active?: boolean;
          name?: string;
          org_id?: string;
          phone?: string | null;
          project_id?: string;
          trade?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "workers_project_id_org_id_fkey";
            columns: ["project_id", "org_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "org_id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      boq_progress: {
        Args: { p_project_id: string };
        Returns: {
          budget: number;
          code: string;
          cost_code_id: string;
          done_qty: number;
          name: string;
          pct_done: number | null;
          qty: number;
          rate: number;
          reported_qty: number;
          sort: number;
          unit: string;
        }[];
      };
      can_edit_dpr: { Args: { p_dpr_id: string }; Returns: boolean };
      decide_dpr: {
        Args: { p_decision: string; p_dpr_id: string; p_note?: string };
        Returns: undefined;
      };
      my_worker_id: { Args: never; Returns: string };
      org_today: { Args: { p_org_id: string }; Returns: string };
      punch_all: {
        Args: { p_kind: string; p_lat?: number; p_lng?: number; p_project_id: string };
        Returns: number;
      };
      punch_worker: {
        Args: { p_kind: string; p_lat?: number; p_lng?: number; p_worker_id: string };
        Returns: Database["public"]["Tables"]["attendance"]["Row"];
      };
      save_dpr: { Args: { p_dpr: Json }; Returns: Json };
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
