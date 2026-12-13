import { NextResponse } from 'next/server';
import { Ingredient, MenuItem, AIForecastItem } from '@/types';

interface ChatRequestBody {
  prompt: string;
  ingredients: Ingredient[];
  menuItems: MenuItem[];
  forecasts: AIForecastItem[];
}

export async function POST(req: Request) {
  try {
    const body: ChatRequestBody = await req.json();
    const { prompt, ingredients, menuItems, forecasts } = body;

    if (!prompt || typeof prompt !== 'string' || prompt.trim() === '') {
      return NextResponse.json(
        { error: 'Pesan pertanyaan tidak boleh kosong.' },
        { status: 400 }
      );
    }

    const cleanPrompt = prompt.trim().toLowerCase();

    // Out-of-scope validation: Testing point #6 (Chatbot harus menolak pertanyaan di luar F&B BeskaBean)
    const outOfScopeKeywords = [
      'presiden', 'politik', 'pemilu', 'sepak bola', 'bola', 'chelsea', 'mu', 'madrid',
      'fisika', 'kimia', 'matematika kuantum', 'astronomi', 'anime', 'crypto', 'bitcoin',
      'saham', 'game', 'dota', 'mobile legends', 'valorant', 'film', 'sinetron'
    ];

    const isOutOfScope = outOfScopeKeywords.some((keyword) => cleanPrompt.includes(keyword));

    if (isOutOfScope) {
      return NextResponse.json({
        reply: 'Mohon maaf, saya adalah Asisten AI Khusus BeskaBean Coffee Roastery. Saya hanya dapat membantu pertanyaan terkait pemantauan stok bahan baku, resep menu, HPP, serta rekomendasi restock ke roastery pusat.',
      });
    }

    // Try calling Gemini API if GEMINI_API_KEY is present
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      try {
        const systemInstruction = `Anda adalah asisten AI operasional resmi BeskaBean Coffee Roastery Cabang UPN Veteran Jakarta.
Tugas Anda adalah membantu Barista dan PIC Cabang (Bapak Anas) memantau stok bahan baku, menganalisis HPP, dan merencanakan pembelian pasokan ke roastery pusat di Palembang.

Konteks Stok Bahan Baku Saat Ini:
${JSON.stringify(ingredients.map(i => ({ nama: i.name, stok: `${i.stock} ${i.unit}`, batas_minimum: `${i.minStock} ${i.unit}`, status: i.stock <= i.minStock ? 'MENIPIS' : 'AMAN' })), null, 2)}

Konteks Resep & Menu:
${JSON.stringify(menuItems.map(m => ({ nama: m.name, harga_jual: `Rp ${m.price.toLocaleString('id-ID')}` })), null, 2)}

Konteks Prediksi Stok & Restock AI:
${JSON.stringify(forecasts.map(f => ({ nama: f.ingredientName, estimasi_hari_habis: `${f.daysUntilDepleted} hari`, saran_order_pusat: `${f.recommendedRestockQty} ${f.unit}`, urgensi: f.urgency })), null, 2)}

Aturan Respon:
1. Jawab secara ringkas, ramah, profesional, dan to the point dalam bahasa Indonesia.
2. Gunakan angka riil dari data di atas.
3. Berikan penekanan jika ada bahan berstatus 'MENIPIS' atau estimasi hari habis kurang dari 3 hari.
4. Jika ditanya hal di luar operasional kafe/kopi BeskaBean, tolak dengan sopan.`;

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [{ text: `${systemInstruction}\n\nPertanyaan User: ${prompt}` }],
                },
              ],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 600,
              },
            }),
          }
        );

        if (geminiRes.ok) {
          const geminiData = await geminiRes.json();
          const candidateText =
            geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (candidateText) {
            return NextResponse.json({ reply: candidateText });
          }
        }
      } catch (e) {
        console.error('Gemini API fetch error, falling back to local heuristic engine:', e);
      }
    }

    // Heuristic Context-Aware Fallback Engine (Reliable, fast, offline)
    let reply = '';

    // Check for low stock / habis
    if (
      cleanPrompt.includes('habis') ||
      cleanPrompt.includes('menipis') ||
      cleanPrompt.includes('kritis') ||
      cleanPrompt.includes('peringatan')
    ) {
      const lowStock = ingredients.filter((i) => i.stock <= i.minStock);
      if (lowStock.length > 0) {
        const list = lowStock
          .map((i) => `• **${i.name}**: sisa ${i.stock.toLocaleString('id-ID')} ${i.unit} (batas minimum: ${i.minStock.toLocaleString('id-ID')} ${i.unit})`)
          .join('\n');
        reply = `⚠️ **Peringatan Bahan Menipis / Kritis:**\nSaat ini ada ${lowStock.length} bahan yang berada pada atau di bawah batas aman:\n\n${list}\n\nDisarankan segera membuat daftar restock ke cabang pusat Palembang.`;
      } else {
        reply = '✅ Seluruh stok bahan baku saat ini berada dalam kondisi **Aman** (di atas batas minimum safety stock).';
      }
    }
    // Check for restock recommendation / order ke pusat
    else if (
      cleanPrompt.includes('restock') ||
      cleanPrompt.includes('pesan') ||
      cleanPrompt.includes('order') ||
      cleanPrompt.includes('palembang') ||
      cleanPrompt.includes('beli')
    ) {
      const urgentItems = forecasts.filter(
        (f) => f.urgency === 'emergency' || f.urgency === 'critical' || f.urgency === 'warning'
      );
      if (urgentItems.length > 0) {
        const list = urgentItems
          .map(
            (f) =>
              `• **${f.ingredientName}**: Sisa stok bertahan ~**${f.daysUntilDepleted} hari**. Rekomendasi order: **${f.recommendedRestockQty.toLocaleString('id-ID')} ${f.unit}**.`
          )
          .join('\n');
        reply = `📦 **Rekomendasi Pembelian Pasokan ke Roastery Pusat (Palembang):**\nBerdasarkan tren konsumsi harian dan estimasi waktu habis, berikut bahan prioritas tinggi:\n\n${list}\n\n*Catatan: Jumlah rekomendasi sudah memperhitungkan waktu kirim (lead time) dan safety stock agar tidak terjadi overstocking (margin 20-50%).*`;
      } else {
        reply = '📦 Saat ini seluruh bahan baku masih mencukupi untuk lebih dari 7 hari ke depan. Belum ada kebutuhan mendesak untuk pengiriman pasokan dari Palembang.';
      }
    }
    // Check for HPP inquiry
    else if (
      cleanPrompt.includes('hpp') ||
      cleanPrompt.includes('modal') ||
      cleanPrompt.includes('margin') ||
      cleanPrompt.includes('biaya')
    ) {
      const matchedMenu = menuItems.find((m) => cleanPrompt.includes(m.name.toLowerCase()));
      if (matchedMenu) {
        let hpp = 0;
        const details = matchedMenu.recipe.map((r) => {
          const ing = ingredients.find((i) => i.id === r.ingredientId);
          const cost = ing ? ing.costPerUnit * r.amount : 0;
          hpp += cost;
          return `  - ${ing?.name || r.ingredientId}: ${r.amount} ${ing?.unit} (Rp ${cost.toLocaleString('id-ID')})`;
        });
        const margin = matchedMenu.price - hpp;
        const marginPct = ((margin / matchedMenu.price) * 100).toFixed(1);

        reply = `💰 **Rincian HPP ${matchedMenu.name}:**\n${details.join('\n')}\n\n• **Total HPP:** Rp ${hpp.toLocaleString('id-ID')} / cup\n• **Harga Jual:** Rp ${matchedMenu.price.toLocaleString('id-ID')}\n• **Gross Margin:** Rp ${margin.toLocaleString('id-ID')} (${marginPct}%)`;
      } else {
        reply = `💰 **Ringkasan HPP Menu BeskaBean:**\n` +
          menuItems
            .map((m) => {
              const hpp = m.recipe.reduce((tot, r) => {
                const ing = ingredients.find((i) => i.id === r.ingredientId);
                return tot + (ing ? ing.costPerUnit * r.amount : 0);
              }, 0);
              const margin = m.price - hpp;
              return `• **${m.name}**: HPP Rp ${hpp.toLocaleString('id-ID')} (Harga: Rp ${m.price.toLocaleString('id-ID')} | Margin: Rp ${margin.toLocaleString('id-ID')})`;
            })
            .join('\n');
      }
    }
    // Specific ingredient inquiry
    else if (
      cleanPrompt.includes('kopi') ||
      cleanPrompt.includes('susu') ||
      cleanPrompt.includes('aren') ||
      cleanPrompt.includes('cup') ||
      cleanPrompt.includes('stok')
    ) {
      const matchedIng = ingredients.filter((i) =>
        cleanPrompt.includes(i.name.toLowerCase()) ||
        cleanPrompt.includes(i.category.toLowerCase()) ||
        (cleanPrompt.includes('kopi') && i.category === 'coffee') ||
        (cleanPrompt.includes('susu') && i.category === 'dairy')
      );

      if (matchedIng.length > 0) {
        const list = matchedIng
          .map((i) => `• **${i.name}**: ${i.stock.toLocaleString('id-ID')} ${i.unit} (Min: ${i.minStock.toLocaleString('id-ID')} ${i.unit})`)
          .join('\n');
        reply = `📊 **Data Stok Bahan Baku:**\n${list}`;
      } else {
        reply = `📊 **Ringkasan Total Stok Bahan Baku BeskaBean:**\n` +
          ingredients
            .map((i) => `• ${i.name}: ${i.stock.toLocaleString('id-ID')} ${i.unit}`)
            .join('\n');
      }
    } else {
      reply = `Halo! Saya Asisten AI BeskaBean. Anda dapat menanyakan:\n1. Status bahan yang menipis (*"Bahan apa yang mau habis?"*)\n2. Rekomendasi restock ke Palembang (*"Berapa saran order minggu ini?"*)\n3. Analisis HPP dan margin (*"Berapa HPP Kopi Susu Beska Creamy?"*)\n4. Cek sisa stok (*"Berapa sisa biji kopi dan susu?"*)`;
    }

    return NextResponse.json({ reply });
  } catch (error) {
    console.error('Chat API Error:', error);
    return NextResponse.json(
      { error: 'Terjadi kesalahan pada server saat memproses pertanyaan.' },
      { status: 500 }
    );
  }
}

