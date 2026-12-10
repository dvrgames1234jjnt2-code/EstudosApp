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
      const allRows: any[] = [];
      const pageSize = 1000;
      let from = 0;
      let fetchErr: any = null;

      while (true) {
        const { data, error } = await sb
          .from('questoes')
          .select('*')
          .order('id', { ascending: true })
          .range(from, from + pageSize - 1);

        if (error) {
          fetchErr = error;
          break;
        }
        const batch = Array.isArray(data) ? data : [];
        allRows.push(...batch);
        if (batch.length < pageSize) break;
        from += pageSize;
      }

      if (!fetchErr && allRows.length > 0) {
        return NextResponse.json({ questions: allRows, source: 'supabase' });
      }
    } catch {
      // Fall back to bundled local question bank
    }
  }

  const localQuestions = loadLocalQuestions();
  return NextResponse.json({ questions: localQuestions, source: 'local' });
}
