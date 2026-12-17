// Der Menüpreis enthält genau ein Getränk je Portion. Nur dessen Pfand kommt hinzu.
export function includedDrinks(item, catalog) {
  if (catalog.get(item.no)?.category !== 'menue') return [];
  return Array.from({length:item.qty}, (_,i) => {
    const drink = catalog.get(item.drinks?.[i]);
    return drink?.category === 'getraenke' ? drink : null;
  });
}

export function lineDeposit(item, catalog) {
  return item.qty * (catalog.get(item.no)?.pfand || 0)
    + includedDrinks(item,catalog).reduce((sum, d) => sum + (d?.pfand || 0), 0);
}

export function drinkSummary(item, catalog) {
  const counts = new Map();
  for (const drink of includedDrinks(item,catalog)) {
    if (drink) counts.set(drink.label, (counts.get(drink.label) || 0) + 1);
  }
  return [...counts].map(([label, count]) => count + ' × ' + label).join(', ');
}
