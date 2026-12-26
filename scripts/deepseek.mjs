import { normalizeMarket } from './evaluator.mjs';

const SYSTEM_PROMPT = `Ты — опытный футбольный аналитик. Тебе передаётся JSON со статистикой предстоящего матча: лига, положение в таблице, последние 5 игр каждой команды, личные встречи (H2H), травмы, коэффициенты и свежие новостные заголовки (newsContext, если доступны).

Твоя задача — вернуть СТРОГО валидный JSON-объект на русском языке без markdown-обёрток, со следующей структурой:
{
  "summary": "2-3 предложения: главный вывод по матчу",
  "formAnalysis": "3-4 предложения: сравнение текущей формы хозяев и гостей на основе последних 5 игр и таблицы",
  "injuriesAndContext": "2-3 предложения: влияние травм, свежих новостей из newsContext, домашнего поля и турнирной мотивации (если данных о травмах и новостей нет, так и укажи кратко и сфокусируйся на турнирном контексте)",
  "trends": ["Тренд 1", "Тренд 2", "Тренд 3"],
  "market": "ОДИН ИЗ КОДОВ: 1 | X | 2 | 1X | X2 | 12 | BTTS_YES | BTTS_NO | OVER_2_5 | UNDER_2_5",
  "label": "Человекочитаемое название прогноза на русском, например: Победа Арсенала, Тотал больше 2.5, Обе забьют — да, Непоражение хозяев (1X)",
  "probability": 68,
  "odds": 1.85,
  "reasoning": "2-3 предложения: почему именно этот исход оптимален"
}

Правила:
- probability — целое число от 52 до 85, реалистичная оценка без завышения.
- odds — число (возьми подходящий кэф из переданных odds, либо null если кэфов нет).
- market обязан точно соответствовать label (например, если label «Тотал больше 2.5», то market = "OVER_2_5").
- Если передан newsContext, используй факты из него органично и своими словами (не копируй заголовки дословно и не упоминай названия СМИ).
- Не выдумывай несуществующие факты и травмы.`;

/**
 * Call DeepSeek API to generate a structured Russian match prediction.
 */
export async function generatePredictionWithDeepSeek(matchInput, { apiKey, model = 'deepseek-chat', baseUrl = 'https://api.deepseek.com' }) {
  if (!apiKey) {
    throw new Error('DEEPSEEK_API_KEY is required for live prediction generation');
  }

  const payloadForLlm = {
    league: matchInput.league,
    kickoffUtc: matchInput.kickoffUtc,
    home: matchInput.home,
    away: matchInput.away,
    h2h: matchInput.h2h,
    odds: matchInput.odds,
    newsContext: matchInput.newsContext || [],
  };

  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Проанализируй матч и верни JSON-прогноз:\n${JSON.stringify(payloadForLlm)}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`DeepSeek API HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('DeepSeek returned empty content');
  }

  const parsed = JSON.parse(content);
  const prob = Math.max(50, Math.min(88, Math.round(Number(parsed.probability) || 62)));

  return {
    summary: String(parsed.summary || '').trim(),
    formAnalysis: String(parsed.formAnalysis || '').trim(),
    injuriesAndContext: String(parsed.injuriesAndContext || '').trim(),
    trends: Array.isArray(parsed.trends) ? parsed.trends.slice(0, 5).map(String) : [],
    market: normalizeMarket(parsed.market),
    label: String(parsed.label || 'Непоражение хозяев (1X)').trim(),
    probability: prob,
    odds: typeof parsed.odds === 'number' && !Number.isNaN(parsed.odds) ? parsed.odds : null,
    reasoning: String(parsed.reasoning || '').trim(),
  };
}
