/* ROBÔ DE AVISOS DO STOCKFLOW PRO - cole este código em script.google.com e execute a função "instalar".
   Ele roda nos servidores do Google a cada 30 minutos, mesmo com o computador e o celular desligados.
   Avisa quando um material fica abaixo do mínimo e manda um resumo por dia no horário escolhido.
   Não compartilhe este código: ele contém o acesso do robô. */

// Preencha só quando tiver a API oficial do WhatsApp (Meta). Enquanto estiver vazio, o robô envia só e-mail.
const WHATSAPP_TOKEN = '';
const WHATSAPP_ID_DO_NUMERO = '';
const WHATSAPP_MODELO = 'alerta_estoque';

const PROJETO = '@@PROJETO@@';
const CHAVE = '@@CHAVE@@';
const ROBO_EMAIL = '@@EMAIL@@';
const ROBO_SENHA = '@@SENHA@@';
const LINK = '@@LINK@@';
const FUSO = 'America/Sao_Paulo';
const EQUIPES = { '6001-1': 'Araraquara 1º ATD', '6001-2': 'Araraquara 2º ATD', '6002-1': 'Araçatuba 1º ATD', '6002-2': 'Araçatuba 2º ATD', '6003': 'Ribeirão Preto', '6004': 'São Carlos', '6005': 'Marília', '6006': 'Bauru', '6008': 'Presidente Prudente' };

function instalar() {
  const s = entrar_();
  const d = ler_(s, 'sf_config/destinos');
  if (!d) throw new Error('Abra o StockFlow no computador, clique em "Avisos", cadastre os destinatários e salve. Depois execute de novo.');
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('verificar').timeBased().everyMinutes(30).create();
  const P = PropertiesService.getScriptProperties();
  P.setProperty('teste', String(d.teste_em || ''));
  P.setProperty('abaixo', baixos_(s).map(x => x.id).join(','));
  const r = enviar_(d, 'Teste do robô de avisos do StockFlow', [], true);
  situacao_(s, r.erros);
  console.log('Robô instalado. Envios feitos: ' + r.ok + (r.erros.length ? '. Problemas: ' + r.erros.join(' | ') : '. Nenhum problema.'));
}

function verificar() {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) return;
  try { verificar_(); } finally { trava.releaseLock(); }
}

function verificar_() {
  const P = PropertiesService.getScriptProperties(), s = entrar_(), erros = [];
  const d = Object.assign({ hora: '07:00' }, ler_(s, 'sf_config/destinos') || {});
  const [hoje, hora] = Utilities.formatDate(new Date(), FUSO, 'yyyy-MM-dd HH:mm').split(' ');
  if (d.teste_em && String(d.teste_em) !== P.getProperty('teste')) {
    erros.push(...enviar_(d, 'Teste do robô de avisos do StockFlow', [], true).erros);
    P.setProperty('teste', String(d.teste_em));
  }
  const baixos = baixos_(s), antes = {};
  String(P.getProperty('abaixo') || '').split(',').forEach(x => { if (x) antes[x] = 1; });
  // Resumo do dia, uma vez por dia no horário escolhido.
  let resumiu = false;
  if (hora >= d.hora && P.getProperty('diario') !== hoje) {
    const r = baixos.length ? enviar_(d, 'Resumo do dia: ' + baixos.length + (baixos.length === 1 ? ' material abaixo' : ' materiais abaixo') + ' do mínimo', baixos) : { ok: 1, erros: [] };
    erros.push(...r.erros);
    if (r.ok) { P.setProperty('diario', hoje); resumiu = true; }
  }
  // Materiais que acabaram de ficar abaixo do mínimo. Cada um é avisado uma vez, até voltar ao normal.
  const novos = baixos.filter(x => !antes[x.id]);
  let ok = true;
  if (novos.length && !resumiu) {
    const r = enviar_(d, novos.length + (novos.length === 1 ? ' material ficou abaixo' : ' materiais ficaram abaixo') + ' do mínimo', novos);
    erros.push(...r.erros); ok = r.ok > 0;
  }
  const guardar = baixos.filter(x => antes[x.id] || ok || resumiu).map(x => x.id).join(',');
  P.setProperty('abaixo', guardar.slice(0, 8500));
  situacao_(s, erros);
}

/* ---------- envio ---------- */
function enviar_(d, titulo, lista, teste) {
  const r = { ok: 0, erros: [] }, esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]);
  const n = v => (Math.round((Number(v) || 0) * 1000) / 1000).toLocaleString('pt-BR');
  const tentar = (quem, fn) => { try { fn(); r.ok++; } catch (e) { r.erros.push(quem + ': ' + String(e.message || e).slice(0, 180)); } };
  const emails = d.email_ativo ? (d.emails || []).filter(x => x.ativo) : [], numeros = d.zap_ativo ? (d.numeros || []).filter(x => x.ativo) : [];
  if (!emails.length && !numeros.length) { r.erros.push('Nenhum e-mail ou número ativo para receber avisos.'); return r; }
  const html = '<div style="font-family:Arial,sans-serif;color:#1F2937"><h2 style="color:#B91C1C;margin:0 0 12px">' + esc(titulo) + '</h2>' + (teste ? '<p>Se você recebeu este e-mail, os avisos do StockFlow estão funcionando.</p>' :
    '<table cellpadding="7" style="border-collapse:collapse;font-size:14px"><tr style="background:#F3F4F6;text-align:left"><th>Equipe</th><th>Código</th><th>Descrição</th><th>Estoque</th><th>Veículo</th><th>Mínimo</th><th>Repor</th></tr>' +
    lista.slice(0, 300).map(x => '<tr style="border-bottom:1px solid #E5E7EB"><td>' + esc(EQUIPES[x.equipe] || x.equipe) + '</td><td>' + esc(x.codigo) + '</td><td>' + esc(x.descricao) + '</td><td>' + n(x.estoque) + '</td><td>' + n(x.veiculo) + '</td><td>' + n(x.minimo) + '</td><td style="color:#B91C1C"><b>' + n(x.minimo - x.total) + '</b></td></tr>').join('') + '</table>' + (lista.length > 300 ? '<p>E mais ' + (lista.length - 300) + '.</p>' : '')) +
    '<p><a href="' + LINK + '">Abrir o StockFlow Pro</a></p></div>';
  const texto = teste ? 'Se você recebeu este e-mail, os avisos do StockFlow estão funcionando.' : lista.map(x => [EQUIPES[x.equipe] || x.equipe, x.codigo, x.descricao, n(x.total) + ' (mín. ' + n(x.minimo) + ')'].join(' - ')).join('\n');
  emails.forEach(x => tentar(x.email, () => MailApp.sendEmail({ to: x.email, subject: '[StockFlow Pro] ' + titulo, body: texto + '\n\n' + LINK, htmlBody: html, name: 'StockFlow Pro' })));
  if (numeros.length && (!WHATSAPP_TOKEN || !WHATSAPP_ID_DO_NUMERO)) r.erros.push('WhatsApp automático: falta configurar a API oficial da Meta no código do robô.');
  else numeros.forEach(x => tentar('WhatsApp ' + x.numero, () => {
    const resumo = teste ? 'teste' : lista.slice(0, 15).map(y => y.codigo + ' ' + (EQUIPES[y.equipe] || '')).join('; ') + (lista.length > 15 ? '; e mais ' + (lista.length - 15) : '');
    const p = [titulo, String(lista.length), resumo].map(t => ({ type: 'text', text: String(t).replace(/\s+/g, ' ').slice(0, 600) }));
    const resp = UrlFetchApp.fetch('https://graph.facebook.com/v24.0/' + WHATSAPP_ID_DO_NUMERO + '/messages', { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + WHATSAPP_TOKEN }, muteHttpExceptions: true,
      payload: JSON.stringify({ messaging_product: 'whatsapp', to: x.numero, type: 'template', template: { name: WHATSAPP_MODELO, language: { code: 'pt_BR' }, components: [{ type: 'body', parameters: p }] } }) });
    if (resp.getResponseCode() >= 300) throw new Error(((JSON.parse(resp.getContentText() || '{}').error) || {}).message || 'erro ' + resp.getResponseCode());
  }));
  return r;
}

/* ---------- Firebase ---------- */
const BASE_ = 'https://firestore.googleapis.com/v1/projects/' + PROJETO + '/databases/(default)/documents';
function pedir_(url, op) {
  const r = UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true, contentType: 'application/json' }, op));
  const t = r.getContentText(), cod = r.getResponseCode();
  if (cod === 404) return null;
  if (cod >= 300) throw new Error('Firebase respondeu ' + cod + ': ' + t.slice(0, 250));
  return JSON.parse(t);
}
function entrar_() {
  return { Authorization: 'Bearer ' + pedir_('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + CHAVE, { method: 'post', payload: JSON.stringify({ email: ROBO_EMAIL, password: ROBO_SENHA, returnSecureToken: true }) }).idToken };
}
function valor_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valor_);
  if ('mapValue' in v) return campos_(v.mapValue.fields);
  return null;
}
function campos_(f) { const o = {}; Object.keys(f || {}).forEach(k => { o[k] = valor_(f[k]); }); return o; }
function ler_(s, caminho) { const d = pedir_(BASE_ + '/' + caminho, { headers: s }); return d ? campos_(d.fields) : null; }
// Materiais com mínimo definido e saldo (estoque + veículo) abaixo dele.
function baixos_(s) {
  const r = pedir_(BASE_ + ':runQuery', { method: 'post', headers: s, payload: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'sf_saldos' }], where: { fieldFilter: { field: { fieldPath: 'minimo' }, op: 'GREATER_THAN', value: { integerValue: '0' } } } } }) });
  return (r || []).filter(x => x.document).map(x => Object.assign({ id: x.document.name.split('/').pop() }, campos_(x.document.fields)))
    .map(x => Object.assign(x, { total: (Number(x.estoque) || 0) + (Number(x.veiculo) || 0) })).filter(x => x.total < Number(x.minimo))
    .sort((a, b) => String(a.equipe).localeCompare(String(b.equipe)) || String(a.descricao).localeCompare(String(b.descricao)));
}
function situacao_(s, erros) {
  pedir_(BASE_ + '/sf_config/robo', { method: 'patch', headers: s, payload: JSON.stringify({ fields: { ultima: { stringValue: new Date().toISOString() }, erros: { arrayValue: { values: erros.slice(0, 10).map(e => ({ stringValue: e })) } } } }) });
}
