// Bildpositionen in beilagen.webp, zeilenweise. Preise kommen ausschließlich aus der Karte.
const pictures = ['32','dip-k','dip-m','g1','g7','g6','g5','148','147','01','05','02'];

export function offersFor(dish, catalog, rules) {
  const no = dish.no.split('-40')[0];
  const numbers = rules.byNumber[no] ?? rules.categories[dish.category] ?? [];
  const upgrade = rules.burgerWithFries[no];
  const list = upgrade ? [upgrade, ...numbers] : numbers;
  return list.flatMap(id => {
    const item = catalog.get(id);
    const swap = id === upgrade;
    if (!item || item.price == null || (swap && (dish.price == null || item.price < dish.price))) return [];
    return [{
      item, swap, picture: pictures.indexOf(swap ? '32' : id),
      price: swap ? Math.round((item.price - dish.price) * 100) / 100 : item.price,
      name: swap ? 'Mit Pommes' : item.name
    }];
  });
}

// Genau einen Burger wechseln. Der Wunsch bleibt beim Gericht, auch bei mehreren Portionen.
export function changeBurger(items, line, rules, undo = false) {
  const target = undo ? line.original : rules.burgerWithFries[line.no];
  if (!target || (undo && rules.burgerWithFries[target] !== line.no)) return;
  const key = undo ? target : 'mit-pommes-' + line.no;
  const next = { no:target, qty:1, note:line.note };
  if (!undo) Object.assign(next, { key, original:line.no });
  const match = items.find(it => (it.key || it.no) === key && it.note === line.note);
  if (match) match.qty++;
  else {
    if (items.some(it => (it.key || it.no) === key)) next.key = key + '-' + crypto.randomUUID();
    items.splice(items.indexOf(line) + 1, 0, next);
  }
  if (--line.qty === 0) items.splice(items.indexOf(line), 1);
  return match || next;
}
