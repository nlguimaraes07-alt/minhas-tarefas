/**
 * Agendador dos avisos do Minhas Tarefas (Google Apps Script).
 * A chave da conta de serviço fica SÓ em Configurações do projeto > Propriedades do script,
 * com o nome CHAVE. Nunca cole a chave neste código nem mande para ninguém.
 *
 * Rode "instalar" uma vez. Depois ele confere sozinho a cada 5 minutos.
 */
function instalar() {
  acesso_(chave_()); // para já se a chave estiver errada
  var ligado = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'verificar'; });
  if (!ligado) { // recriar um acionador que já existe pode fazer ele parar de disparar
    PropertiesService.getScriptProperties().setProperty('ULTIMA', String(Date.now()));
    ScriptApp.newTrigger('verificar').timeBased().everyMinutes(5).create();
  }
  console.log('Tudo certo: agendador ligado.');
}

/** Manda um aviso agora, para conferir se chega. */
function testar() {
  var k = chave_(), token = acesso_(k), total = 0;
  listar_(k, token, 'users').forEach(function (u) {
    listar_(k, token, u.path + '/devices').forEach(function (d) {
      if (enviar_(k, token, d, { title: 'Minhas Tarefas', body: 'Aviso de teste: está funcionando!', tag: 'teste' })) total++;
    });
  });
  console.log(total ? 'Enviado para ' + total + ' aparelho(s).' : 'Nenhum aparelho com avisos ativados.');
}

/** Mostra o que o agendador está vendo, sem enviar nada. */
function diagnosticar() {
  var k = chave_(), token = acesso_(k), ultima = Number(PropertiesService.getScriptProperties().getProperty('ULTIMA'));
  var ligado = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'verificar'; });
  var linhas = ['Agendador ligado: ' + (ligado ? 'sim' : 'NÃO')], usuarios = listar_(k, token, 'users');
  if (!usuarios.length) linhas.push('Nenhuma conta encontrada no banco.');
  usuarios.forEach(function (u) {
    var tz = u.tz || 'America/Sao_Paulo', f = function (ms) { return Utilities.formatDate(new Date(ms), tz, 'yyyy-MM-dd HH:mm'); };
    var tarefas = listar_(k, token, u.path + '/tasks'), hoje = f(Date.now()).slice(0, 10);
    linhas.push('Fuso: ' + tz + ' | agora: ' + f(Date.now()) + ' | última verificação: ' + (ultima ? f(ultima) : 'nunca'));
    linhas.push('Folga hoje: ' + (u.off && u.off[hoje] ? 'sim' : 'não') + ' | resumo: ' + (u.summary || 'desligado') + ' | aparelhos: ' + listar_(k, token, u.path + '/devices').length + ' | tarefas: ' + tarefas.length);
    tarefas.filter(function (t) { return t.time; }).forEach(function (t) {
      var feita = t.type === 'daily' ? t.doneOn >= hoje : !!t.doneOn;
      linhas.push('- "' + t.name + '" às ' + t.time + (feita ? ' (feita)' : ' (pendente)') + (t.type === 'gone' ? ' (apagada)' : t.type === 'daily' ? ', repete: ' + (t.rule || 'todo dia') : ', data: ' + (t.date || 'sem data')) + ', criada em ' + f(t.created));
    });
  });
  console.log(linhas.join('\n'));
}

function verificar() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var props = PropertiesService.getScriptProperties(), agora = Date.now();
    // Se ficou parado, não despeja avisos velhos: olha no máximo 1 hora para trás.
    var antes = Math.max(Number(props.getProperty('ULTIMA')) || agora - 300000, agora - 3600000);
    var k = chave_(), token = acesso_(k), envios = [];
    listar_(k, token, 'users').forEach(function (u) {
      var avisos = avisos_(listar_(k, token, u.path + '/tasks'), u, antes, agora);
      if (!avisos.length) return;
      listar_(k, token, u.path + '/devices').forEach(function (d) {
        avisos.forEach(function (a) { envios.push([d, a]); });
      });
    });
    props.setProperty('ULTIMA', String(agora)); // só avança se a leitura deu certo
    var ok = envios.filter(function (e) { return enviar_(k, token, e[0], e[1]); }).length;
    if (envios.length) console.log('Avisos enviados: ' + ok + ' de ' + envios.length);
  } finally { lock.releaseLock(); }
}

/** Quais avisos caem no intervalo (antes, agora], no fuso do usuário. */
function avisos_(tarefas, usuario, antes, agora) {
  var tz = usuario.tz || 'America/Sao_Paulo';
  var f = function (ms, fmt) { return Utilities.formatDate(new Date(ms), tz, fmt); };
  var de = f(antes, 'yyyy-MM-dd HH:mm'), ate = f(agora, 'yyyy-MM-dd HH:mm');
  // Perto da meia-noite o intervalo pega dois dias: cada aviso é conferido no dia em que foi marcado.
  var dias = [de.slice(0, 10), ate.slice(0, 10)].filter(function (d, i, l) { return l.indexOf(d) === i; }), avisos = [];
  var aviso = function (t, dia, texto) { return { title: (t.crit ? 'Crítico: ' : '') + t.name, body: texto, tag: 'tarefa-' + t.id, id: t.id, day: dia }; };
  tarefas = tarefas.filter(function (t) { return t.type !== 'gone'; }).sort(function (a, b) { return (b.crit ? 1 : 0) - (a.crit ? 1 : 0) || a.created - b.created; });
  dias.forEach(function (dia) {
    var naHora = function (h) { var x = dia + ' ' + h; return !!h && x > de && x <= ate; };
    var pendentes = tarefas.filter(function (t) { return t.type === 'daily' ? cai_(t.rule, dia) && !(t.doneOn >= dia) : !t.doneOn && !(t.date > dia); });
    // Folga: só avisam as variáveis marcadas para este dia.
    var folga = !!(usuario.off && usuario.off[dia]);
    if (folga) pendentes = pendentes.filter(function (t) { return t.date === dia; });
    // Variável com data avisa só naquele dia; sem data, todo dia até concluir.
    pendentes.forEach(function (t) {
      if (!t.time || (t.date && t.date !== dia)) return;
      if (naHora(t.time)) avisos.push(aviso(t, dia, 'Ainda não foi feita. Aviso das ' + t.time + '.'));
      // Crítico: repete a cada hora, até 3 vezes, no mesmo dia. Se a pessoa adiou, vale o "Lembrar em 1 hora".
      else if (t.crit && !(t.snoozeDay === dia && t.snooze > antes) && [1, 2, 3].some(function (n) {
        var h = Number(t.time.slice(0, 2)) + n; return h < 24 && naHora((h < 10 ? '0' : '') + h + t.time.slice(2));
      })) avisos.push(aviso(t, dia, 'Continua pendente desde ' + t.time + '.'));
    });
    if (!folga && naHora(usuario.summary) && pendentes.length) {
      var nomes = pendentes.slice(0, 8).map(function (t) { return '• ' + (t.crit ? 'Crítico: ' : '') + t.name + (t.date && t.date < dia ? ' (atrasada)' : ''); });
      if (pendentes.length > 8) nomes.push('e mais ' + (pendentes.length - 8));
      avisos.push({ title: pendentes.length === 1 ? 'Falta 1 tarefa' : 'Faltam ' + pendentes.length + ' tarefas', body: nomes.join('\n'), tag: 'resumo' });
    }
  });
  tarefas.forEach(function (t) { // "Lembrar em 1 hora"
    if (!t.snooze || t.snooze <= antes || t.snooze > agora) return;
    var dia = t.snoozeDay || ate.slice(0, 10);
    if (t.type === 'daily' ? !(t.doneOn >= dia) : !t.doneOn) avisos.push(aviso(t, dia, 'Você pediu para lembrar de novo.'));
  });
  return avisos;
}

/** A fixa vale neste dia? rule: vazio = todo dia, '12345' = dias da semana (0 = domingo), 'm5' = dia do mês. */
function cai_(rule, dia) {
  if (!rule) return true;
  var d = new Date(dia + 'T12:00:00Z');
  if (rule.charAt(0) !== 'm') return rule.indexOf(String(d.getUTCDay())) >= 0;
  return d.getUTCDate() === Math.min(Number(rule.slice(1)), new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate());
}

function chave_() {
  var v = PropertiesService.getScriptProperties().getProperty('CHAVE');
  if (!v) throw new Error('Falta a propriedade CHAVE nas Configurações do projeto.');
  return JSON.parse(v);
}

function acesso_(k) {
  var s = Math.floor(Date.now() / 1000), b64 = function (x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); };
  var corpo = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify({
    iss: k.client_email, aud: 'https://oauth2.googleapis.com/token', iat: s, exp: s + 3600,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging' }));
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: {
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: corpo + '.' + b64(Utilities.computeRsaSha256Signature(corpo, k.private_key)) } });
  return JSON.parse(r.getContentText()).access_token;
}

function base_(k) { return 'https://firestore.googleapis.com/v1/projects/' + k.project_id + '/databases/(default)/documents/'; }

function listar_(k, token, path) {
  var itens = [], pagina = '';
  do {
    var r = JSON.parse(UrlFetchApp.fetch(base_(k) + path + '?pageSize=300' + (pagina ? '&pageToken=' + encodeURIComponent(pagina) : ''),
      { headers: { Authorization: 'Bearer ' + token } }).getContentText());
    (r.documents || []).forEach(function (d) {
      var o = { id: d.name.split('/').pop(), path: d.name.split('/documents/')[1] };
      Object.keys(d.fields || {}).forEach(function (c) {
        o[c] = valor_(d.fields[c]);
      });
      itens.push(o);
    });
    pagina = r.nextPageToken;
  } while (pagina);
  return itens;
}

function valor_(v) {
  if ('integerValue' in v) return Number(v.integerValue);
  if ('stringValue' in v) return v.stringValue;
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if (!('mapValue' in v)) return null;
  var o = {}, f = v.mapValue.fields || {};
  Object.keys(f).forEach(function (c) { o[c] = valor_(f[c]); });
  return o;
}

function enviar_(k, token, aparelho, dados) {
  var r = UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + k.project_id + '/messages:send', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ message: { token: aparelho.token, data: dados, webpush: { headers: { Urgency: 'high', TTL: '3600' } } } }) });
  if (r.getResponseCode() === 200) return true;
  if (r.getResponseCode() === 404) // aparelho desinstalou o app ou desligou os avisos
    UrlFetchApp.fetch(base_(k) + aparelho.path, { method: 'delete', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token } });
  console.warn('Aviso não enviado: ' + r.getResponseCode() + ' ' + r.getContentText());
  return false;
}
