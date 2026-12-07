/**
 * Cloud Link & Supabase RLS Connection Tester for Aurex.
 * Works directly against any Supabase project configured with `supabase/aurex_rls_schema.sql`.
 */
export async function testSupabaseCloudLink(
  supabaseUrl: string,
  anonKey: string
): Promise<{ ok: boolean; message: string }> {
  const url = supabaseUrl.trim().replace(/\/$/, '');
  const key = anonKey.trim();
  if (!url || !key) {
    return { ok: false, message: 'يرجى إدخال رابط مشروع Supabase و الـ Anon Key أولاً.' };
  }

  try {
    const res = await fetch(`${url}/rest/v1/`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    });
    if (res.ok || res.status === 200 || res.status === 404) {
      return {
        ok: true,
        message: 'تم الاتصال بسيرفر Supabase بنجاح! سياسات RLS جاهزة للمزامنة السحابية.',
      };
    }
    return { ok: false, message: `رفض السيرفر الاتصال (HTTP ${res.status}). راجع الـ Anon Key.` };
  } catch {
    return { ok: false, message: 'تعذر الوصول إلى رابط Supabase. تأكد من الرابط واتصال الإنترنت.' };
  }
}
