import test from 'node:test';
import assert from 'node:assert/strict';
import { createLyricsSearch } from '../server/lyrics/index.mjs';
import { createTimingSearch, parseTiming } from '../tools/karaoke/timing.mjs';
import { compareTiming, activeAt, complete, measure } from '../tools/karaoke/alignment.mjs';

const request = { source: 'lrclib', title: 'Riva', artist: 'Isole' };
const track = { id: 8, trackName: 'Riva', artistName: 'Isole', instrumental: false, plainLyrics: 'Bozza\nNuova' };
const options = data => ({ fetchImpl: async () => Response.json(data) });
const fixture = async (source, data) => (await createTimingSearch(options(data))({ ...request, source })).results[0];
const lrc = syncedLyrics => parseTiming({ source: 'lrclib', status: 'available', externalId: '8' }, syncedLyrics);
const ttml = async body => (await fixture('better-lyrics', { ttml: '<tt><body>' + body + '</body></tt>' })).timing;
const qq = content => fixture('qq', { provider: 'qq', lyrics: '<QrcInfos><LyricInfo><Lyric_1 LyricContent="'
  + content + '"/></LyricInfo></QrcInfos>' });

test('scarti per occorrenza, lacune e residui dopo uno spostamento globale', () => {
  const doc = lrc('[00:01.100]A\n[00:02.100]B\n[00:05.000]D');
  const { lines } = compareTiming('A\nB\nC\nD', doc);
  const refs = [1000, 2000, 3000, 4000].map((start, index) => ({ index, start, end: start + 300 }));
  assert.deepEqual(measure(lines, refs, 'start'), { total: 4, n: 3, median: 100, p95: 1000, shift: 100,
    residualMedian: 0, residualP95: 900 });
  assert.deepEqual(measure(lines, refs, 'end'), { total: 4, n: 0, median: null, p95: null, shift: null,
    residualMedian: null, residualP95: null });
});

test('percorso esplicito, LRCLIB tiene separate le versioni, il testo semplice e i tempi anche per ID', async () => {
  const data = [{ ...track, syncedLyrics: '[00:01.99] Altro' }, { ...track, id: 9, syncedLyrics: null }];
  const find = createTimingSearch(options(data));
  await assert.rejects(find({ ...request, lyrics: 'privato' }), { code: 'LYRICS_QUERY' });
  await assert.rejects(find({ ...request, timing: true }), { code: 'LYRICS_QUERY' });
  const result = await find(request);
  const ordinary = await createLyricsSearch(options(data))(request);
  assert.deepEqual(result.results.map(({ timing, ...plain }) => plain), ordinary.results);
  const [{ timing, lyrics }, other] = result.results;
  assert.equal(lyrics, 'Bozza\nNuova');
  assert.deepEqual(timing.origin, { source: 'lrclib', externalId: '8', format: 'lrc' });
  assert.equal(timing.lines[0].text, 'Altro');
  assert.equal(timing.lines[0].start, 1990);
  assert.deepEqual(other.timing.lines, []);
  const detail = await createTimingSearch(options(data[0]))({ source: 'lrclib', externalId: '8' });
  assert.deepEqual(detail.results[0], result.results[0]);
});

test('tempi malformati e limiti di espansione non cancellano un testo LRCLIB valido', async () => {
  for (const raw of [{}, '\ud800', 'x'.repeat(500001), '[00:01]<b>x</b>', '[00:01]'.repeat(20001) + 'x',
    '[00:02]'.repeat(201) + 'a'.repeat(1000), '[00:01]' + '<00:01>a'.repeat(30001)]) {
    const record = await fixture('lrclib', [{ ...track, syncedLyrics: raw }]);
    assert.deepEqual(record.timing.issues, ['invalid']);
    assert.equal(record.lyrics, track.plainLyrics);
    assert.deepEqual(record.timing.lines, []);
  }
  assert.deepEqual(lrc('[00:78]Qui').issues, ['marker']);
  assert.deepEqual(lrc('[00:01]Qui [00:02]Là').issues, ['invalid']);
  assert.deepEqual(lrc('[offset:1]\n[offset:-2]\n[00:00]Qui').issues, ['offset']);
  assert.equal(lrc('[offset:1]\n[offset:-2]\n[00:00]Qui').offsetMs, null);
  const bad = await fixture('better-lyrics', { ttml: '<tt><body><p begin="errore" end="2s">Riva</p></body></tt>' });
  assert.equal(bad.lyrics, 'Riva');
  assert.equal(bad.timing.lines[0].start, null);
  assert.equal(bad.timing.lines[0].end, 2000);
  assert.deepEqual(bad.timing.issues, ['time']);
});

test('LRC KuGou e LRCLIB, marcatori interni, ripetizioni, spazi, pause e nessuna fine dedotta', async () => {
  const lyrics = '\uFEFF[ar:Isole]\n[by:Ada]\n[offset:-210]\n[00:01.3][00:10.040] Via\n'
    + '[00:02:50]   <00:02.53>Luce <00:03>qui\n[00:04]\n[00:06] Via';
  const record = await fixture('kugou', { provider: 'kugou', lyrics });
  assert.equal(record.credits, 'by: Ada');
  for (const doc of [record.timing, lrc(lyrics)]) {
    assert.equal(doc.offsetMs, -210);
    assert.deepEqual(doc.lines.map(l => l.start), [1300, 2500, 4000, 6000, 10040]);
    assert.ok(doc.lines.every(l => l.end === null));
    assert.deepEqual(doc.lines[1].fragments.map(p => [p.word, p.start, p.end]), [[2, 2530, null], [7, 3000, null]]);
    assert.equal(doc.lines[2].pause, true);
    assert.equal(activeAt(compareTiming(record.lyrics, doc), 2850), null);
  }
  const repeated = lrc('[00:01][00:20]<00:01>Via');
  assert.deepEqual(repeated.issues, ['repeated-markers']);
  assert.ok(repeated.lines.every(l => !l.fragments.length));
});

test('TTML assoluto, durata, spazi, frammenti non lessicali e confini UTF-16 sul testo salvato', async () => {
  const doc = await ttml('<div><p begin="00:00:01.0004" end="0:04.25"><span begin="1s" dur="250ms">Cit</span>'
    + '<span begin="1.25s" end="2s">tà</span> 🌙 <span begin="2s" end="2.9s">l’aria </span>'
    + '<span begin="3" end="4">è qui</span></p></div>');
  const [line] = doc.lines;
  assert.deepEqual([line.start, line.end], [1000, 4250]);
  assert.equal(line.fragments[0].end, 1250);
  assert.equal(line.fragments.filter(f => f.word !== undefined).length, 1);
  const saved = "\r\n[STROFA 2]\r\n🌙 CITTA\u0300,   L'ARIA! È qui…  ";
  const match = compareTiming(saved, doc);
  assert.equal(match.lines[0].index, 2);
  assert.deepEqual(match.issues, []);
  const word = activeAt(match, 2100).word;
  assert.equal(saved.slice(word.from, word.to), "L'ARIA");
  assert.equal(activeAt(match, 1750).word, undefined);
  assert.equal(activeAt(match, 3250).word, undefined);
  assert.equal(activeAt(match, 4250), null);
  assert.equal(activeAt(match, 4250, 500).line.start, 1000);
  assert.equal(activeAt(match, 1100, 500), null);
});

test('TTML annidato, br, tempi parziali, XML ostile e profili non supportati', async () => {
  const doc = await ttml('<p begin="1" end="5"><span begin="1" end="2"><span begin="1" end="1.5">Qui</span>'
    + '</span><br/><span begin="3s">Là</span></p>');
  assert.ok(doc.issues.includes('multiline'));
  const match = compareTiming('Qui\nLà', doc);
  assert.equal(activeAt(match, 1200).word.end, 1500);
  assert.equal(activeAt(match, 3000), null);
  assert.equal(match.lines[1].start, null);
  assert.equal(match.lines[1].words[0].start, 3000);
  assert.deepEqual((await ttml('<div timeContainer="seq"><p>Qui</p></div>')).issues, ['invalid']);
  await assert.rejects(fixture('better-lyrics', { ttml: '<!DOCTYPE tt><tt><body/></tt>' }), { code: 'LYRICS_INVALID' });
  await assert.rejects(qq('[1,2]bad(3,'), { code: 'LYRICS_INVALID' });
});

test('QRC assoluto, ruoli e crediti esclusi, intervalli di parola e pause esplicite', async () => {
  const { lyrics, timing } = await qq('[ti:Riva]\n[ar:Isole]\n[offset:75]\n[0,50]Riva - Isole(0,50)\n'
    + '[50,50]Lyrics by: Ada(50,50)\n[1200,900]Qui (1200,350)è(1550,550)\n[2100,4000]\n[6100,1000]Qui è(6100,1000)');
  assert.equal(lyrics, 'Qui è\n\nQui è');
  assert.equal(timing.offsetMs, 75);
  const match = compareTiming(lyrics, timing);
  assert.deepEqual(match.pauses, [{ start: 2100, end: 6100 }]);
  assert.equal(activeAt(match, 1549).word.start, 1200);
  assert.equal(activeAt(match, 1550).word.end, 2100);
  assert.equal(activeAt(match, 2100), null);
  assert.equal(activeAt(match, 6099), null);
  assert.equal(activeAt(match, 6100).word, undefined);
  assert.equal(activeAt(match, 6100).line.end, 7100);
});

test('tempi incoerenti, fuori audio, sovrapposti, ordine inverso e registrazione incompatibile', async () => {
  const { timing } = await qq('[900,400]Qui(900,600)\n[1100,400]È(1100,400)\n[800,0]Là(800,0)\n'
    + '[999999999999999999,10]Ora');
  const match = compareTiming('Qui\nÈ\nLà\nOra', timing, { durationMs: 1200 });
  for (const issue of ['duration', 'fragment-range', 'overlap', 'order', 'time', 'outside']) assert.ok(match.issues.includes(issue));
  assert.equal(activeAt(match, 1150), null);
  assert.ok(!complete(match.lines[0].words[0]));
  assert.equal(match.lines[3].start, null);
  assert.equal(activeAt(compareTiming('Qui\nÈ\nLà\nOra', timing, { incompatible: true }), 950), null);
});

test('tagli live, aggiunte e ritornelli ambigui lasciano scoperte le sole occorrenze incerte', () => {
  const doc = lrc('[00:00]Via\n[00:01]Torna\n[00:03]Luce 2\n[00:05]Torna\n[00:08]Fine');
  const match = compareTiming('Via\nTorna\nFine', doc);
  assert.deepEqual(match.missing, [1]);
  assert.deepEqual(match.extra, [1, 2, 3]);
  assert.ok(match.issues.includes('ambiguous'));
  const edited = compareTiming('Via\nTorna\nLuce 3\nTorna\nAncora\nFine', doc);
  assert.deepEqual(edited.missing, [2, 4]);
  assert.deepEqual(edited.extra, [2]);
  assert.deepEqual(edited.lines.map(line => line.start), [0, 1000, 5000, 8000]);
  assert.equal(edited.recording, 'unverified');
  assert.deepEqual(compareTiming('Via\nTorna qui\nLuce 2\nTorna\nFine', doc).missing, [1]);
  assert.deepEqual(compareTiming('Altro brano', doc).lines, []);
  assert.ok(compareTiming('Via\n'.repeat(2000), lrc('[00:01]Via\n'.repeat(2001))).issues.includes('comparison-limit'));
});
