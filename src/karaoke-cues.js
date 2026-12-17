function sourceLabel(word) {
  if (word.fragment) return 'Frammento salvato';
  if (word.derived) return 'Attacco salvato · fine ricavata';
  if (word.estimatedStart && word.estimatedEnd) return 'Parola stimata';
  if (word.estimatedStart) return 'Attacco stimato · fine salvata';
  if (word.estimatedEnd) return 'Attacco salvato · fine stimata';
  return word.corrected ? 'Tempi corretti a mano' : 'Tempi salvati';
}

// Il pulsante mantiene il focus. La riga si compone una sola volta, usando
// gli indici assoluti del testo (anche per parole uguali e grafemi composti).
export function wordPainter(line, verse, lyrics, parts, guide, motion) {
  const target = line.querySelector('button') ?? line;
  const nodes = [];
  if (parts.length) {
    line.classList.add('k-words');
    const content = document.createDocumentFragment();
    let cursor = verse.from;
    for (const { from, to } of parts) {
      const node = document.createElement('span');
      node.textContent = lyrics.slice(from, to);
      content.append(lyrics.slice(cursor, from), node);
      nodes.push(node);
      cursor = to;
    }
    content.append(lyrics.slice(cursor, verse.to));
    target.replaceChildren(content);
  }
  const stage = line.closest('.k-stage');
  const mark = document.createElement('mark');
  const ink = document.createElement('span');
  mark.append(ink);
  let current, count = 0;

  function follow() {
    if (!current || !stage?.clientHeight || stage.scrollHeight <= stage.clientHeight) return;
    const top = mark.offsetTop, bottom = top + mark.offsetHeight;
    if (top < stage.scrollTop || bottom > stage.scrollTop + stage.clientHeight - 8) {
      stage.scrollTop = Math.max(0, top - stage.clientHeight * .3);
    }
  }

  function paint({ active, word, sung = 0, progress, countdown }) {
    line.classList.toggle('singing', Boolean(active));
    if (active) line.setAttribute('aria-current', 'true');
    else line.removeAttribute('aria-current');
    if (current !== word) {
      if (current) mark.replaceWith(ink.firstChild);
      current = word;
      if (word) {
        ink.append(nodes[sung].firstChild);
        nodes[sung].append(mark);
        follow();
      }
    }
    while (count < sung) nodes[count++].classList.add('k-sung');
    while (count > sung) nodes[--count].classList.remove('k-sung');
    if (guide) guide.textContent = word ? sourceLabel(word) : countdown ? `Attacco tra ${countdown} s`
      : active && !parts.length ? 'Frase' : '';
    fill(progress);
  }

  function fill(progress) {
    if (current && !motion.matches) mark.style.setProperty('--sweep', (progress * 100).toFixed(2) + '%');
  }
  return { paint, fill, follow };
}
