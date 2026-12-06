import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { loadLocalQuestions } from '@/lib/localQuestionsStore';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';

  if (url && key && !url.includes('placeholder') && key !== 'placeholder') {
    try {
      const sb = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await sb
        .from('questoes')
        .select('*')
        .order('id', { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        return NextResponse.json({ questions: data, source: 'supabase' });
      }
    } catch {
      // Fall back to bundled local question bank
    }
  }

  const localQuestions = loadLocalQuestions();
  return NextResponse.json({ questions: localQuestions, source: 'local' });
}
