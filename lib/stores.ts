export interface StoreInfo {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** коэффициент к справочной цене, пока нет реальных цен магазина */
  estimateFactor: number;
  /** откуда берутся цены */
  dataNote: string;
}

export const STORES: StoreInfo[] = [
  { id: "magnum", name: "Magnum", emoji: "🟥", color: "#E8505B", estimateFactor: 0.96, dataNote: "Онлайн-каталог только в Kaspi.kz, открытого API нет" },
  { id: "small", name: "Small", emoji: "🟩", color: "#3BAA6E", estimateFactor: 1.0, dataNote: "Открытого API нет, цены есть в Glovo и Wolt" },
  { id: "arbuz", name: "Arbuz.kz", emoji: "🍉", color: "#2E9E5B", estimateFactor: 1.07, dataNote: "Внутренний API закрыт в robots.txt" },
  { id: "galmart", name: "Galmart", emoji: "🟦", color: "#3D6FD6", estimateFactor: 1.18, dataNote: "Внутренний API закрыт в robots.txt" },
  { id: "anvar", name: "Anvar", emoji: "🟨", color: "#E3A72F", estimateFactor: 0.94, dataNote: "Открытого API нет" },
];

export const storeById = (id: string) => STORES.find((s) => s.id === id);
