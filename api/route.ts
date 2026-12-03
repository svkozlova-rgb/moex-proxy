import type { VercelRequest, VercelResponse } from '@vercel/node';
import fetch from 'node-fetch';

const CACHE = new Map<string, { price: number; time: number }>();
const CACHE_TTL = 5 * 60 * 1000; // кеш 5 минут

function getFromCache(ticker: string, board: string): number | null {
  const key = `${board}:${ticker}`;
  const cached = CACHE.get(key);
  if (cached && Date.now() - cached.time < CACHE_TTL) return cached.price;
  return null;
}

async function fetchPrice(board: string, ticker: string): Promise<number> {
  const url = `https://iss.moex.com/iss/engines/stock/markets/${board}/boards/${board}/securities/${ticker}.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`MOEX HTTP ${res.status}`);
  const data = await res.json();
  const marketdata = data.marketdata?.data?.[0];
  if (!marketdata) throw new Error('Нет данных');
  const priceStr = marketdata.LAST || marketdata.PREVLEGALCLOSEPRICE;
  if (!priceStr) throw new Error('Цена не найдена');
  return parseFloat(String(priceStr).replace(',', '.'));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const [, type, ticker] = req.url?.split('/') ?? [];
  if (!type || !ticker) return res.status(400).json({ error: 'Укажите тип и тикер' });

  const boardMap: Record<string, string> = {
    stock: 'TQBR', fund: 'TQTF', bond: 'TQCB', ofz: 'TQOB'
  };
  const board = boardMap[type.toLowerCase()];
  if (!board) return res.status(400).json({ error: 'Тип должен быть stock/fund/bond/ofz' });

  try {
    let price = getFromCache(ticker, board);
    if (price === null) {
      price = await fetchPrice(board, ticker);
