// Neura AI · Edge Function "chat": valida o usuário, roteia para o agente, chama o Claude e salva no banco.
// A chave ANTHROPIC_API_KEY fica só nos secrets do Supabase — nunca no frontend.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding/base64";

const CORS = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const AGENTS: Record<string, { name: string; role: string; keys: RegExp }> = {
  marketing: { name: "Agente de Marketing", role: "especialista em marketing: conteúdo, campanhas, redes sociais, posicionamento e métricas de comunicação", keys: /campanh|marketing|post|rede|conte[uú]do|instagram|an[uú]ncio|lan[cç]amento|p[uú]blico|marca|campaign|content|brand|social/i },
  finance: { name: "Agente Financeiro", role: "especialista financeiro: relatórios, indicadores, custos, orçamento, fluxo de caixa e precificação", keys: /financ|relat[oó]rio|custo|despesa|receita|or[cç]amento|caixa|fatura|lucro|gasto|pre[cç]o|budget|revenue|cost|invoice|profit/i },
  operations: { name: "Agente de Operações", role: "especialista em operações: processos, fluxos de trabalho, prazos, estoque, logística e produtividade", keys: /process|opera[cç]|fluxo|otimiz|prazo|estoque|log[ií]stica|gargalo|rotina|produtividade|workflow|deadline|inventory|bottleneck/i },
};
const TONES: Record<string, string> = { Formal: "Use tom formal e profissional.", "Descontraído": "Use tom leve e descontraído, sem perder a precisão." };
const TEXT_TYPES = /^(text\/|application\/(json|csv|xml))/;
const MAX_INPUT = 8000;


// Modo demonstração: sem ANTHROPIC_API_KEY, responde com textos programados (salvos no banco como conversa real)
const DEMO = !Deno.env.get("ANTHROPIC_API_KEY");
const DEMO_TEXT: Record<string, (q: string) => string> = {
  marketing: () => `## Proposta de campanha
- **Objetivo:** aumentar o reconhecimento da marca em 30 dias.
- **Canais:** Instagram, LinkedIn e e-mail para a base atual.
- **Conteúdo:** 3 posts por semana + 1 vídeo curto de bastidores.
- **Métrica principal:** alcance e taxa de cliques.

**Próximos passos**
1. Definir o público prioritário
2. Escrever os textos dos 3 primeiros posts
3. Montar o calendário do mês`,
  finance: () => `## Panorama financeiro
- **Receitas:** organize por produto/serviço para ver o que mais contribui.
- **Custos fixos:** folha, ferramentas e aluguel — revise assinaturas sem uso.
- **Fluxo de caixa:** projete 90 dias com entradas e saídas previstas.

**Próximos passos**
1. Enviar a planilha de receitas e despesas
2. Definir metas mensais
3. Agendar revisão quinzenal`,
  operations: () => `## Diagnóstico de processos
- **Gargalo comum:** aprovações manuais que travam o fluxo.
- **Oportunidade:** automatizar confirmações e lembretes para clientes.
- **Padronização:** checklists para tarefas que se repetem.

**Próximos passos**
1. Listar as etapas do processo atual
2. Marcar onde há espera ou retrabalho
3. Escolher uma etapa para automatizar primeiro`,
  central: (q) => `Recebi sua solicitação: **"${q.slice(0, 120)}"**.

Posso direcionar para:
- **Marketing:** conteúdo, campanhas e redes sociais
- **Financeiro:** relatórios, custos e indicadores
- **Operações:** processos, prazos e produtividade

**Próximos passos**
1. Diga qual setor envolve sua demanda
2. Informe prazo e objetivo
3. Anexe arquivos de apoio, se tiver`,
};
const demoReply = (primary: string, team: string[], q: string) =>
  (team.length > 1 ? team.map((k) => DEMO_TEXT[k](q)).join(`

`) : DEMO_TEXT[primary](q)) + `

_Resposta de demonstração — a IA ainda não está conectada._`;
const sse = (o: unknown) => new TextEncoder().encode(`data: ${JSON.stringify(o)}\n\n`);
const fail = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function route(text: string, wanted: string, enabled: (k: string) => boolean) {
  if (wanted !== "auto") return { primary: wanted, team: wanted === "central" ? [] : [wanted] };
  const team = Object.keys(AGENTS).filter((k) => AGENTS[k].keys.test(text) && enabled(k));
  return { primary: team.length === 1 ? team[0] : "central", team };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return fail(405, "method_not_allowed");

  const auth = req.headers.get("Authorization") ?? "";
  const url = Deno.env.get("SUPABASE_URL")!;
  const userDb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userDb.auth.getUser();
  if (!user) return fail(401, "unauthorized");
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  let body: { conversation_id?: string; content?: string; agent?: string; attachments?: { path: string; name: string; type: string; size: number }[] };
  try { body = await req.json(); } catch { return fail(400, "invalid_json"); }
  const content = (body.content ?? "").trim();
  const wanted = body.agent ?? "auto";
  const files = (body.attachments ?? []).slice(0, 5);
  if (!content && !files.length) return fail(400, "empty_message");
  if (content.length > MAX_INPUT) return fail(400, "message_too_long");
  if (!["auto", "central", ...Object.keys(AGENTS)].includes(wanted)) return fail(400, "invalid_agent");
  if (files.some((f) => !f.path?.startsWith(`${user.id}/`))) return fail(403, "forbidden_attachment");

  // Limite simples de uso: 20 mensagens por minuto por usuário
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin.from("messages").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("role", "user").gte("created_at", since);
  if ((count ?? 0) >= 20) return fail(429, "rate_limited");

  const { data: profile } = await admin.from("profiles").select("full_name, settings").eq("id", user.id).single();
  const settings = (profile?.settings ?? {}) as Record<string, unknown>;
  const enabled = (k: string) => settings[`agent-${k}`] !== false;
  const { primary, team } = route(content, wanted, enabled);
  if (primary !== "central" && !enabled(primary)) return fail(409, "agent_paused");

  // Conversa: valida dono (RLS) ou cria uma nova
  let convId = body.conversation_id;
  if (convId) {
    const { data } = await userDb.from("conversations").select("id").eq("id", convId).maybeSingle();
    if (!data) return fail(404, "conversation_not_found");
  } else {
    const { data, error } = await userDb.from("conversations").insert({ title: (content || files[0].name).slice(0, 60), agent: wanted }).select("id").single();
    if (error) return fail(500, "conversation_error");
    convId = data.id;
  }

  const { data: history } = await admin.from("messages").select("role, content").eq("conversation_id", convId).eq("status", "done").order("created_at", { ascending: false }).limit(20);
  const { data: memories } = settings.useMemory === false ? { data: [] } : await admin.from("memories").select("content").eq("user_id", user.id).limit(30);
  await admin.from("messages").insert({ conversation_id: convId, user_id: user.id, role: "user", content: content || "(anexo)", attachments: files });

  // Anexos: imagens e PDF vão como blocos nativos; texto/CSV/JSON inline; DOCX/XLSX ficam salvos (análise ainda não suportada)
  const blocks: Anthropic.ContentBlockParam[] = [];
  const notes: string[] = [];
  for (const f of files) {
    const { data: blob } = await userDb.storage.from("attachments").download(f.path);
    if (!blob) { notes.push(`Não foi possível ler "${f.name}".`); continue; }
    if (/^image\/(png|jpeg|gif|webp)$/.test(f.type)) blocks.push({ type: "image", source: { type: "base64", media_type: f.type as "image/png", data: encodeBase64(await blob.arrayBuffer()) } });
    else if (f.type === "application/pdf") blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: encodeBase64(await blob.arrayBuffer()) }, title: f.name });
    else if (TEXT_TYPES.test(f.type)) blocks.push({ type: "text", text: `Arquivo "${f.name}":\n${(await blob.text()).slice(0, 100_000)}` });
    else notes.push(`O arquivo "${f.name}" foi recebido, mas a leitura desse formato ainda não está disponível.`);
  }
  blocks.push({ type: "text", text: [content || "Analise o(s) anexo(s).", ...notes].join("\n\n") });

  const who = primary === "central" ? "Neura, a assistente central que coordena os agentes de Marketing, Financeiro e Operações" : `${AGENTS[primary].name}, ${AGENTS[primary].role}`;
  const collab = team.length > 1 ? `\nEsta demanda envolve ${team.map((k) => AGENTS[k].name).join(", ")}. Responda em seções com um título (##) para cada agente e feche com um resumo integrado.` : "";
  const system = `Você é ${who}, parte da Neura AI, plataforma de agentes para empresas. Responda no idioma do usuário, em Markdown (títulos, listas, blocos de código quando útil), de forma objetiva e acionável. Termine sugerindo até 3 próximos passos em uma lista curta.${collab}
${TONES[String(settings.tone)] ?? ""}
Usuário: ${profile?.full_name ?? "não informado"}. Empresa: ${settings.company ?? "não informada"} (${settings.segment ?? "segmento não informado"}).
${memories?.length ? `Preferências e contexto salvos pelo usuário (use quando relevante):\n- ${memories.map((m) => m.content).join("\n- ")}` : ""}
Nunca invente números da empresa: se faltar dado, peça ou deixe claro que é uma estimativa.`;

  const messages: Anthropic.MessageParam[] = [...(history ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content })), { role: "user", content: blocks }];
  const client = DEMO ? null : new Anthropic(); // lê ANTHROPIC_API_KEY
  const started = Date.now();

  const stream = new ReadableStream({
    async start(ctrl) {
      let text = "", status = "done", usage = { input_tokens: 0, output_tokens: 0 };
      ctrl.enqueue(sse({ type: "meta", conversation_id: convId, agent: primary, team }));
      if (DEMO) {
        for (const w of demoReply(primary, team, content || "anexo").split(/(?<= )/)) {
          if (req.signal.aborted) { status = "stopped"; break; }
          text += w; ctrl.enqueue(sse({ type: "text", text: w }));
          await new Promise((r) => setTimeout(r, 25));
        }
      } else {
      const ai = client!.beta.messages.stream({
        model: "claude-opus-5-5",
        max_tokens: 8000,
        output_config: { effort: "low" },
        system,
        messages,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      } as never);
      req.signal.addEventListener("abort", () => ai.abort());
      try {
        ai.on("text", (t: string) => { text += t; ctrl.enqueue(sse({ type: "text", text: t })); });
        const final = await ai.finalMessage();
        usage = final.usage;
        if (final.stop_reason === "refusal") { status = "error"; text ||= "Não posso ajudar com essa solicitação."; ctrl.enqueue(sse({ type: "text", text })); }
      } catch (e) {
        status = req.signal.aborted ? "stopped" : "error";
        if (status === "error") { console.error(e); ctrl.enqueue(sse({ type: "error", error: "ai_unavailable" })); }
      }
      }
      const { data: saved } = await admin.from("messages").insert({
        conversation_id: convId, user_id: user.id, role: "assistant", agent: primary, content: text || "(sem resposta)",
        status, tokens_in: usage.input_tokens, tokens_out: usage.output_tokens, latency_ms: Date.now() - started,
      }).select("id").single();
      await admin.from("conversations").update({ updated_at: new Date().toISOString() }).eq("id", convId);
      try { ctrl.enqueue(sse({ type: "done", message_id: saved?.id, status })); ctrl.close(); } catch { /* cliente desconectou */ }
    },
  });
  return new Response(stream, { headers: { ...CORS, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
});
