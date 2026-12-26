import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://drsckrzbuwtfqayceqrd.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRyc2NrcnpidXd0ZnFheWNlcXJkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgyMzc2ODYsImV4cCI6MjExMzgxMzY4Nn0.Zx-rQXgbo0WPIbOuiaGfl_It3XUcVUwAyKsohJHonGw';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  },
  global: {
    headers: {
      'x-client-app': 'finca-san-mateo-erp'
    }
  }
});
