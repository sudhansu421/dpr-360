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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      approval_history: {
        Row: {
          action: string
          at: string
          by_name: string | null
          by_user: string | null
          entity: string
          entity_id: string
          id: number
          note: string | null
          org_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          at?: string
          by_name?: string | null
          by_user?: string | null
          entity: string
          entity_id: string
          id?: never
          note?: string | null
          org_id: string
        }
        Update: {
          action?: string
          at?: string
          by_name?: string | null
          by_user?: string | null
          entity?: string
          entity_id?: string
          id?: never
          note?: string | null
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_history_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          in_at: string
          in_lat: number | null
          in_lng: number | null
          note: string | null
          org_id: string
          out_at: string | null
          out_lat: number | null
          out_lng: number | null
          project_id: string
          self_marked: boolean
          updated_at: string
          updated_by: string | null
          work_date: string
          worker_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          in_at: string
          in_lat?: number | null
          in_lng?: number | null
          note?: string | null
          org_id?: string
          out_at?: string | null
          out_lat?: number | null
          out_lng?: number | null
          project_id: string
          self_marked?: boolean
          updated_at?: string
          updated_by?: string | null
          work_date: string
          worker_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          in_at?: string
          in_lat?: number | null
          in_lng?: number | null
          note?: string | null
          org_id?: string
          out_at?: string | null
          out_lat?: number | null
          out_lng?: number | null
          project_id?: string
          self_marked?: boolean
          updated_at?: string
          updated_by?: string | null
          work_date?: string
          worker_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "attendance_worker_id_project_id_fkey"
            columns: ["worker_id", "project_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      bills: {
        Row: {
          bill_date: string
          bill_no: string
          cost_code_id: string | null
          created_at: string
          created_by: string | null
          deductions: number
          description: string | null
          due_date: string | null
          gross_amount: number
          gst_amount: number
          id: string
          kind: string
          org_id: string
          party_id: string
          po_id: string | null
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          bill_date: string
          bill_no: string
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          deductions?: number
          description?: string | null
          due_date?: string | null
          gross_amount: number
          gst_amount?: number
          id?: string
          kind?: string
          org_id?: string
          party_id: string
          po_id?: string | null
          project_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bill_date?: string
          bill_no?: string
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          deductions?: number
          description?: string | null
          due_date?: string | null
          gross_amount?: number
          gst_amount?: number
          id?: string
          kind?: string
          org_id?: string
          party_id?: string
          po_id?: string | null
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bills_cost_code_id_project_id_fkey"
            columns: ["cost_code_id", "project_id"]
            isOneToOne: false
            referencedRelation: "cost_codes"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "bills_party_id_org_id_fkey"
            columns: ["party_id", "org_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "bills_po_id_project_id_fkey"
            columns: ["po_id", "project_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "bills_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      cash_entries: {
        Row: {
          amount: number
          category: string
          cost_code_id: string | null
          created_at: string
          created_by: string | null
          entry_date: string
          head_id: string | null
          id: string
          kind: string
          mode: string
          narration: string | null
          org_id: string
          party_id: string | null
          payment_id: string | null
          project_id: string
          ref: string | null
          updated_at: string
          updated_by: string | null
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          entry_date: string
          head_id?: string | null
          id?: string
          kind: string
          mode?: string
          narration?: string | null
          org_id?: string
          party_id?: string | null
          payment_id?: string | null
          project_id: string
          ref?: string | null
          updated_at?: string
          updated_by?: string | null
          worker_id?: string | null
        }
        Update: {
          amount?: number
          category?: string
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          entry_date?: string
          head_id?: string | null
          id?: string
          kind?: string
          mode?: string
          narration?: string | null
          org_id?: string
          party_id?: string | null
          payment_id?: string | null
          project_id?: string
          ref?: string | null
          updated_at?: string
          updated_by?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_entries_cost_code_id_project_id_fkey"
            columns: ["cost_code_id", "project_id"]
            isOneToOne: false
            referencedRelation: "cost_codes"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "cash_entries_head_fk"
            columns: ["head_id", "org_id"]
            isOneToOne: false
            referencedRelation: "expense_heads"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "cash_entries_party_id_org_id_fkey"
            columns: ["party_id", "org_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "cash_entries_payment_id_project_id_fkey"
            columns: ["payment_id", "project_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "cash_entries_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "cash_entries_worker_id_project_id_fkey"
            columns: ["worker_id", "project_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      cost_codes: {
        Row: {
          budget: number | null
          code: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          org_id: string
          project_id: string
          qty: number
          rate: number
          sort: number
          unit: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          budget?: number | null
          code: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          org_id?: string
          project_id: string
          qty?: number
          rate?: number
          sort?: number
          unit: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          budget?: number | null
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          org_id?: string
          project_id?: string
          qty?: number
          rate?: number
          sort?: number
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cost_codes_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          contact: string | null
          created_at: string
          created_by: string | null
          email: string | null
          gstin: string | null
          id: string
          is_active: boolean
          name: string
          org_id: string
          pan: string | null
          phone: string | null
          state_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contact?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean
          name: string
          org_id?: string
          pan?: string | null
          phone?: string | null
          state_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          contact?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean
          name?: string
          org_id?: string
          pan?: string | null
          phone?: string | null
          state_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_state_fk"
            columns: ["state_id", "org_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      doc_counters: {
        Row: {
          kind: string
          last_no: number
          project_id: string
        }
        ComputedFields: never
        Insert: {
          kind: string
          last_no?: number
          project_id: string
        }
        Update: {
          kind?: string
          last_no?: number
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "doc_counters_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      dpr_items: {
        Row: {
          cost_code_id: string
          dpr_id: string
          id: string
          labour_nos: number | null
          location: string | null
          org_id: string
          project_id: string
          qty: number
          remarks: string | null
          sort: number
        }
        ComputedFields: never
        Insert: {
          cost_code_id: string
          dpr_id: string
          id?: string
          labour_nos?: number | null
          location?: string | null
          org_id: string
          project_id: string
          qty: number
          remarks?: string | null
          sort?: number
        }
        Update: {
          cost_code_id?: string
          dpr_id?: string
          id?: string
          labour_nos?: number | null
          location?: string | null
          org_id?: string
          project_id?: string
          qty?: number
          remarks?: string | null
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "dpr_items_cost_code_id_project_id_fkey"
            columns: ["cost_code_id", "project_id"]
            isOneToOne: false
            referencedRelation: "cost_codes"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "dpr_items_dpr_id_project_id_fkey"
            columns: ["dpr_id", "project_id"]
            isOneToOne: false
            referencedRelation: "dprs"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      dpr_photos: {
        Row: {
          caption: string | null
          created_at: string
          created_by: string | null
          dpr_id: string
          id: string
          lat: number | null
          lng: number | null
          org_id: string
          project_id: string
          storage_path: string
          taken_at: string | null
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          created_by?: string | null
          dpr_id: string
          id?: string
          lat?: number | null
          lng?: number | null
          org_id?: string
          project_id: string
          storage_path: string
          taken_at?: string | null
        }
        Update: {
          caption?: string | null
          created_at?: string
          created_by?: string | null
          dpr_id?: string
          id?: string
          lat?: number | null
          lng?: number | null
          org_id?: string
          project_id?: string
          storage_path?: string
          taken_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dpr_photos_dpr_id_project_id_fkey"
            columns: ["dpr_id", "project_id"]
            isOneToOne: false
            referencedRelation: "dprs"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      dprs: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string | null
          hindrance: string | null
          id: string
          org_id: string
          plan_tomorrow: string | null
          prepared_by: string | null
          prepared_by_id: string | null
          project_id: string
          report_date: string
          safety: string | null
          status: string
          updated_at: string
          updated_by: string | null
          visitors: string | null
          weather: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          hindrance?: string | null
          id?: string
          org_id?: string
          plan_tomorrow?: string | null
          prepared_by?: string | null
          prepared_by_id?: string | null
          project_id: string
          report_date: string
          safety?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          visitors?: string | null
          weather?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          hindrance?: string | null
          id?: string
          org_id?: string
          plan_tomorrow?: string | null
          prepared_by?: string | null
          prepared_by_id?: string | null
          project_id?: string
          report_date?: string
          safety?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          visitors?: string | null
          weather?: string
        }
        Relationships: [
          {
            foreignKeyName: "dprs_prepared_by_fk"
            columns: ["prepared_by_id", "org_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "dprs_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      employees: {
        Row: {
          code: string | null
          created_at: string
          created_by: string | null
          designation: string | null
          email: string | null
          id: string
          is_active: boolean
          name: string
          org_id: string
          phone: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          created_by?: string | null
          designation?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          org_id?: string
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          code?: string | null
          created_at?: string
          created_by?: string | null
          designation?: string | null
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          org_id?: string
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_heads: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          kind: string
          name: string
          org_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          org_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          org_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expense_heads_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      grns: {
        Row: {
          challan_no: string | null
          created_at: string
          created_by: string | null
          grn_date: string
          id: string
          no: string
          org_id: string
          party_id: string | null
          po_id: string | null
          project_id: string
          remarks: string | null
          vehicle_no: string | null
        }
        ComputedFields: never
        Insert: {
          challan_no?: string | null
          created_at?: string
          created_by?: string | null
          grn_date: string
          id?: string
          no: string
          org_id: string
          party_id?: string | null
          po_id?: string | null
          project_id: string
          remarks?: string | null
          vehicle_no?: string | null
        }
        Update: {
          challan_no?: string | null
          created_at?: string
          created_by?: string | null
          grn_date?: string
          id?: string
          no?: string
          org_id?: string
          party_id?: string | null
          po_id?: string | null
          project_id?: string
          remarks?: string | null
          vehicle_no?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "grns_party_id_org_id_fkey"
            columns: ["party_id", "org_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "grns_po_id_project_id_fkey"
            columns: ["po_id", "project_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "grns_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      material_requests: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string | null
          id: string
          no: string
          org_id: string
          project_id: string
          remarks: string | null
          request_date: string
          required_by: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          no: string
          org_id: string
          project_id: string
          remarks?: string | null
          request_date: string
          required_by?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          no?: string
          org_id?: string
          project_id?: string
          remarks?: string | null
          request_date?: string
          required_by?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "material_requests_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      material_txns: {
        Row: {
          cost_code_id: string | null
          created_at: string
          created_by: string | null
          grn_id: string | null
          id: string
          issued_to: string | null
          issued_to_employee_id: string | null
          issued_to_party_id: string | null
          kind: string
          material_id: string
          org_id: string
          po_item_id: string | null
          project_id: string
          qty: number
          rate: number | null
          remarks: string | null
          txn_date: string
          updated_at: string
          updated_by: string | null
          used_for: string | null
        }
        ComputedFields: never
        Insert: {
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          grn_id?: string | null
          id?: string
          issued_to?: string | null
          issued_to_employee_id?: string | null
          issued_to_party_id?: string | null
          kind: string
          material_id: string
          org_id?: string
          po_item_id?: string | null
          project_id: string
          qty: number
          rate?: number | null
          remarks?: string | null
          txn_date: string
          updated_at?: string
          updated_by?: string | null
          used_for?: string | null
        }
        Update: {
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          grn_id?: string | null
          id?: string
          issued_to?: string | null
          issued_to_employee_id?: string | null
          issued_to_party_id?: string | null
          kind?: string
          material_id?: string
          org_id?: string
          po_item_id?: string | null
          project_id?: string
          qty?: number
          rate?: number | null
          remarks?: string | null
          txn_date?: string
          updated_at?: string
          updated_by?: string | null
          used_for?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "material_txns_cost_code_id_project_id_fkey"
            columns: ["cost_code_id", "project_id"]
            isOneToOne: false
            referencedRelation: "cost_codes"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "material_txns_grn_id_project_id_fkey"
            columns: ["grn_id", "project_id"]
            isOneToOne: false
            referencedRelation: "grns"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "material_txns_issued_employee_fk"
            columns: ["issued_to_employee_id", "org_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "material_txns_issued_party_fk"
            columns: ["issued_to_party_id", "org_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "material_txns_material_id_org_id_fkey"
            columns: ["material_id", "org_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "material_txns_po_item_id_project_id_fkey"
            columns: ["po_item_id", "project_id"]
            isOneToOne: false
            referencedRelation: "po_items"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "material_txns_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      materials: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          hsn: string | null
          id: string
          is_active: boolean
          min_stock: number
          name: string
          org_id: string
          unit: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          created_by?: string | null
          hsn?: string | null
          id?: string
          is_active?: boolean
          min_stock?: number
          name: string
          org_id?: string
          unit: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          hsn?: string | null
          id?: string
          is_active?: boolean
          min_stock?: number
          name?: string
          org_id?: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materials_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      mr_items: {
        Row: {
          id: string
          material_id: string
          mr_id: string
          note: string | null
          org_id: string
          project_id: string
          qty: number
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          material_id: string
          mr_id: string
          note?: string | null
          org_id: string
          project_id: string
          qty: number
          sort?: number
        }
        Update: {
          id?: string
          material_id?: string
          mr_id?: string
          note?: string | null
          org_id?: string
          project_id?: string
          qty?: number
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "mr_items_material_id_org_id_fkey"
            columns: ["material_id", "org_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "mr_items_mr_id_project_id_fkey"
            columns: ["mr_id", "project_id"]
            isOneToOne: false
            referencedRelation: "material_requests"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      org_settings: {
        Row: {
          address: string | null
          approve_dpr: boolean
          approve_mr: boolean
          approve_payment: boolean
          approve_po: boolean
          created_at: string
          created_by: string | null
          email: string | null
          full_day_hours: number
          gstin: string | null
          half_day_hours: number
          idle_minutes: number
          logo_path: string | null
          org_id: string
          ot_rate: number
          phone: string | null
          time_zone: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          approve_dpr?: boolean
          approve_mr?: boolean
          approve_payment?: boolean
          approve_po?: boolean
          created_at?: string
          created_by?: string | null
          email?: string | null
          full_day_hours?: number
          gstin?: string | null
          half_day_hours?: number
          idle_minutes?: number
          logo_path?: string | null
          org_id: string
          ot_rate?: number
          phone?: string | null
          time_zone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          approve_dpr?: boolean
          approve_mr?: boolean
          approve_payment?: boolean
          approve_po?: boolean
          created_at?: string
          created_by?: string | null
          email?: string | null
          full_day_hours?: number
          gstin?: string | null
          half_day_hours?: number
          idle_minutes?: number
          logo_path?: string | null
          org_id?: string
          ot_rate?: number
          phone?: string | null
          time_zone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "org_settings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          org_code: string
          owner_user_id: string | null
          plan: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          org_code: string
          owner_user_id?: string | null
          plan?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          org_code?: string
          owner_user_id?: string | null
          plan?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      parties: {
        Row: {
          address: string | null
          contact: string | null
          created_at: string
          created_by: string | null
          email: string | null
          gstin: string | null
          id: string
          is_active: boolean
          kind: string
          name: string
          org_id: string
          pan: string | null
          phone: string | null
          state_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          contact?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          org_id?: string
          pan?: string | null
          phone?: string | null
          state_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          contact?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          org_id?: string
          pan?: string | null
          phone?: string | null
          state_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "parties_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parties_state_fk"
            columns: ["state_id", "org_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          bill_id: string | null
          cost_code_id: string | null
          created_at: string
          created_by: string | null
          head_id: string | null
          id: string
          mode: string
          no: string
          org_id: string
          party_id: string | null
          pay_date: string
          post_to_cash: boolean
          project_id: string
          ref: string | null
          remarks: string | null
          status: string
          updated_at: string
          updated_by: string | null
          post_payment_to_cash: undefined | null
        }
        ComputedFields: "post_payment_to_cash"
        Insert: {
          amount: number
          approved_at?: string | null
          approved_by?: string | null
          bill_id?: string | null
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          head_id?: string | null
          id?: string
          mode: string
          no: string
          org_id: string
          party_id?: string | null
          pay_date: string
          post_to_cash?: boolean
          project_id: string
          ref?: string | null
          remarks?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          bill_id?: string | null
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          head_id?: string | null
          id?: string
          mode?: string
          no?: string
          org_id?: string
          party_id?: string | null
          pay_date?: string
          post_to_cash?: boolean
          project_id?: string
          ref?: string | null
          remarks?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_bill_id_project_id_fkey"
            columns: ["bill_id", "project_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "payments_cost_code_fk"
            columns: ["cost_code_id", "project_id"]
            isOneToOne: false
            referencedRelation: "cost_codes"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "payments_head_fk"
            columns: ["head_id", "org_id"]
            isOneToOne: false
            referencedRelation: "expense_heads"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "payments_party_id_org_id_fkey"
            columns: ["party_id", "org_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "payments_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      po_items: {
        Row: {
          id: string
          material_id: string
          org_id: string
          po_id: string
          project_id: string
          qty: number
          rate: number
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          material_id: string
          org_id: string
          po_id: string
          project_id: string
          qty: number
          rate: number
          sort?: number
        }
        Update: {
          id?: string
          material_id?: string
          org_id?: string
          po_id?: string
          project_id?: string
          qty?: number
          rate?: number
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "po_items_material_id_org_id_fkey"
            columns: ["material_id", "org_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "po_items_po_id_project_id_fkey"
            columns: ["po_id", "project_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "project_id"]
          },
        ]
      }
      profiles: {
        Row: {
          all_projects: boolean
          created_at: string
          created_by: string | null
          email: string | null
          full_name: string
          id: string
          is_active: boolean
          last_login_at: string | null
          login_name: string
          org_id: string
          phone: string | null
          role_id: string
          updated_at: string
          updated_by: string | null
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          all_projects?: boolean
          created_at?: string
          created_by?: string | null
          email?: string | null
          full_name: string
          id: string
          is_active?: boolean
          last_login_at?: string | null
          login_name: string
          org_id: string
          phone?: string | null
          role_id: string
          updated_at?: string
          updated_by?: string | null
          worker_id?: string | null
        }
        Update: {
          all_projects?: boolean
          created_at?: string
          created_by?: string | null
          email?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          last_login_at?: string | null
          login_name?: string
          org_id?: string
          phone?: string | null
          role_id?: string
          updated_at?: string
          updated_by?: string | null
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_role_id_org_id_fkey"
            columns: ["role_id", "org_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "profiles_worker_same_org"
            columns: ["worker_id", "org_id"]
            isOneToOne: false
            referencedRelation: "workers"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      project_members: {
        Row: {
          created_at: string
          created_by: string | null
          org_id: string
          project_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          org_id?: string
          project_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          org_id?: string
          project_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "project_members_user_id_org_id_fkey"
            columns: ["user_id", "org_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      projects: {
        Row: {
          client: string | null
          code: string | null
          contract_value: number | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          end_date: string | null
          engineer_id: string | null
          engineer_name: string | null
          id: string
          location: string | null
          name: string
          org_id: string
          pm_id: string | null
          pm_name: string | null
          start_date: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          client?: string | null
          code?: string | null
          contract_value?: number | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          end_date?: string | null
          engineer_id?: string | null
          engineer_name?: string | null
          id?: string
          location?: string | null
          name: string
          org_id?: string
          pm_id?: string | null
          pm_name?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client?: string | null
          code?: string | null
          contract_value?: number | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          end_date?: string | null
          engineer_id?: string | null
          engineer_name?: string | null
          id?: string
          location?: string | null
          name?: string
          org_id?: string
          pm_id?: string | null
          pm_name?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_customer_fk"
            columns: ["customer_id", "org_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "projects_engineer_fk"
            columns: ["engineer_id", "org_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "projects_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_pm_fk"
            columns: ["pm_id", "org_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          closed: boolean
          cost_code_id: string | null
          created_at: string
          created_by: string | null
          delivery_by: string | null
          gst_pct: number
          id: string
          mr_id: string | null
          no: string
          org_id: string
          party_id: string
          po_date: string
          project_id: string
          status: string
          terms: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          closed?: boolean
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          delivery_by?: string | null
          gst_pct?: number
          id?: string
          mr_id?: string | null
          no: string
          org_id: string
          party_id: string
          po_date: string
          project_id: string
          status?: string
          terms?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          closed?: boolean
          cost_code_id?: string | null
          created_at?: string
          created_by?: string | null
          delivery_by?: string | null
          gst_pct?: number
          id?: string
          mr_id?: string | null
          no?: string
          org_id?: string
          party_id?: string
          po_date?: string
          project_id?: string
          status?: string
          terms?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_cost_code_id_project_id_fkey"
            columns: ["cost_code_id", "project_id"]
            isOneToOne: false
            referencedRelation: "cost_codes"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "purchase_orders_mr_id_project_id_fkey"
            columns: ["mr_id", "project_id"]
            isOneToOne: false
            referencedRelation: "material_requests"
            referencedColumns: ["id", "project_id"]
          },
          {
            foreignKeyName: "purchase_orders_party_id_org_id_fkey"
            columns: ["party_id", "org_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "purchase_orders_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_locked: boolean
          key: string
          name: string
          org_id: string
          permissions: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_locked?: boolean
          key: string
          name: string
          org_id?: string
          permissions?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_locked?: boolean
          key?: string
          name?: string
          org_id?: string
          permissions?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "roles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      states: {
        Row: {
          created_at: string
          created_by: string | null
          gst_code: string
          id: string
          is_active: boolean
          is_union_territory: boolean
          name: string
          org_id: string
          short_code: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          gst_code: string
          id?: string
          is_active?: boolean
          is_union_territory?: boolean
          name: string
          org_id?: string
          short_code: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          gst_code?: string
          id?: string
          is_active?: boolean
          is_union_territory?: boolean
          name?: string
          org_id?: string
          short_code?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "states_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      workers: {
        Row: {
          contractor_id: string | null
          contractor_name: string | null
          created_at: string
          created_by: string | null
          daily_wage: number
          id: string
          id_ref: string | null
          is_active: boolean
          name: string
          org_id: string
          phone: string | null
          project_id: string
          trade: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          contractor_id?: string | null
          contractor_name?: string | null
          created_at?: string
          created_by?: string | null
          daily_wage?: number
          id?: string
          id_ref?: string | null
          is_active?: boolean
          name: string
          org_id?: string
          phone?: string | null
          project_id: string
          trade?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          contractor_id?: string | null
          contractor_name?: string | null
          created_at?: string
          created_by?: string | null
          daily_wage?: number
          id?: string
          id_ref?: string | null
          is_active?: boolean
          name?: string
          org_id?: string
          phone?: string | null
          project_id?: string
          trade?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workers_contractor_fk"
            columns: ["contractor_id", "org_id"]
            isOneToOne: false
            referencedRelation: "parties"
            referencedColumns: ["id", "org_id"]
          },
          {
            foreignKeyName: "workers_project_id_org_id_fkey"
            columns: ["project_id", "org_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id", "org_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      boq_progress: {
        Args: { p_project_id: string }
        Returns: {
          budget: number
          code: string
          cost_code_id: string
          done_qty: number
          name: string
          pct_done: number
          qty: number
          rate: number
          reported_qty: number
          sort: number
          unit: string
        }[]
      }
      budget_summary: {
        Args: { p_project_id: string }
        Returns: {
          actual: number
          balance: number
          billed: number
          budget: number
          cash: number
          code: string
          committed: number
          cost_code_id: string
          name: string
          qty: number
          rate: number
          sort: number
          unit: string
        }[]
      }
      can_access_project: { Args: { p_project_id: string }; Returns: boolean }
      can_edit_dpr: { Args: { p_dpr_id: string }; Returns: boolean }
      cash_summary: {
        Args: { p_from: string; p_project_id: string; p_to: string }
        Returns: {
          closing: number
          mode: string
          opening: number
          total_in: number
          total_out: number
        }[]
      }
      create_organization: {
        Args: {
          p_full_name: string
          p_login_name: string
          p_org_code: string
          p_org_name: string
        }
        Returns: string
      }
      current_org_id: { Args: Record<PropertyKey, never>; Returns: string }
      decide_dpr: {
        Args: { p_decision: string; p_dpr_id: string; p_note?: string }
        Returns: undefined
      }
      decide_mr: {
        Args: { p_decision: string; p_mr_id: string; p_note?: string }
        Returns: undefined
      }
      decide_payment: {
        Args: { p_decision: string; p_note?: string; p_payment_id: string }
        Returns: undefined
      }
      decide_po: {
        Args: { p_decision: string; p_note?: string; p_po_id: string }
        Returns: undefined
      }
      get_my_context: { Args: Record<PropertyKey, never>; Returns: Json }
      has_perm: {
        Args: { p_action: string; p_module: string }
        Returns: boolean
      }
      is_org_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_org_code_available: { Args: { p_code: string }; Returns: boolean }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_reserved_org_code: { Args: { p_code: string }; Returns: boolean }
      is_valid_permissions: { Args: { p: Json }; Returns: boolean }
      module_actions: { Args: Record<PropertyKey, never>; Returns: Json }
      my_worker_id: { Args: Record<PropertyKey, never>; Returns: string }
      next_doc_no: {
        Args: { p_kind: string; p_project_id: string }
        Returns: string
      }
      normalize_org_code: { Args: { p_code: string }; Returns: string }
      org_today: { Args: { p_org_id: string }; Returns: string }
      party_dues: {
        Args: { p_project_id?: string }
        Returns: {
          billed: number
          bills_count: number
          deductions: number
          kind: string
          last_bill: string
          name: string
          outstanding: number
          overdue: number
          paid: number
          party_id: string
          payable: number
          pending: number
        }[]
      }
      po_item_received: {
        Args: { p_project_id: string }
        Returns: {
          po_item_id: string
          received: number
        }[]
      }
      post_payment_to_cash: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["payments"]["Row"],
            Database["public"]["Tables"]["payments"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      punch_all: {
        Args: {
          p_kind: string
          p_lat?: number
          p_lng?: number
          p_project_id: string
        }
        Returns: number
      }
      punch_worker: {
        Args: {
          p_kind: string
          p_lat?: number
          p_lng?: number
          p_worker_id: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          id: string
          in_at: string
          in_lat: number | null
          in_lng: number | null
          note: string | null
          org_id: string
          out_at: string | null
          out_lat: number | null
          out_lng: number | null
          project_id: string
          self_marked: boolean
          updated_at: string
          updated_by: string | null
          work_date: string
          worker_id: string
        }
        SetofOptions: {
          from: "*"
          to: "attendance"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      receive_grn: { Args: { p_grn: Json }; Returns: Json }
      record_approval: {
        Args: {
          p_action: string
          p_entity: string
          p_entity_id: string
          p_note?: string
          p_org_id: string
        }
        Returns: undefined
      }
      record_login: { Args: Record<PropertyKey, never>; Returns: undefined }
      save_dpr: { Args: { p_dpr: Json }; Returns: Json }
      save_mr: { Args: { p_mr: Json }; Returns: Json }
      save_payment: { Args: { p_pay: Json }; Returns: Json }
      save_po: { Args: { p_po: Json }; Returns: Json }
      seed_default_roles: { Args: { p_org_id: string }; Returns: string }
      seed_expense_heads: { Args: { p_org_id: string }; Returns: undefined }
      set_po_closed: {
        Args: { p_closed: boolean; p_po_id: string }
        Returns: undefined
      }
      set_user_projects: {
        Args: { p_project_ids: string[]; p_user_id: string }
        Returns: undefined
      }
      site_rollout_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_workers: number
          approved_7d: number
          boq_items: number
          dprs_7d: number
          first_dpr_date: string
          last_dpr_date: string
          last_punch_date: string
          members: number
          name: string
          pending_dprs: number
          project_id: string
          punch_days_7d: number
          status: string
        }[]
      }
      stock_summary: {
        Args: { p_project_id: string; p_upto?: string }
        Returns: {
          avg_rate: number
          balance: number
          category: string
          in_qty: number
          material_id: string
          min_stock: number
          name: string
          out_qty: number
          unit: string
          value: number
        }[]
      }
      storage_dpr_folder_ok: {
        Args: { p_name: string; p_write: boolean }
        Returns: boolean
      }
      storage_org_folder_ok: {
        Args: { p_name: string; p_write: boolean }
        Returns: boolean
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
    Enums: {},
  },
} as const
