import { Ingredient, MenuItem, Order, StockOpnameRecord } from '@/types';

export const INITIAL_INGREDIENTS: Ingredient[] = [
  {
    id: 'ing-1',
    name: 'Biji Kopi House Blend (Palembang Roast)',
    category: 'coffee',
    stock: 4500, // 4.5 kg dalam gram
    unit: 'gr',
    minStock: 1500, // min 1.5 kg
    costPerUnit: 220, // Rp 220 / gram (~Rp 220.000 / kg)
    lastRestockDate: '2026-11-15',
  },
  {
    id: 'ing-2',
    name: 'Susu UHT Fresh Milk',
    category: 'dairy',
    stock: 12000, // 12 Liter dalam ml
    unit: 'ml',
    minStock: 4000, // min 4 Liter
    costPerUnit: 20, // Rp 20 / ml (~Rp 20.000 / Liter)
    lastRestockDate: '2026-11-18',
  },
  {
    id: 'ing-3',
    name: 'Gula Aren Cair Asli',
    category: 'sweetener',
    stock: 1800, // 1.8 Liter dalam ml
    unit: 'ml',
    minStock: 1000,
    costPerUnit: 35, // Rp 35 / ml
    lastRestockDate: '2026-11-16',
  },
  {
    id: 'ing-4',
    name: 'Bubuk Krimer Nabati',
    category: 'dairy',
    stock: 900, // 900 gram (hampir menipis)
    unit: 'gr',
    minStock: 1000, // batas 1000gr -> memicu alert!
    costPerUnit: 60, // Rp 60 / gr
    lastRestockDate: '2026-11-10',
  },
  {
    id: 'ing-5',
    name: 'Sirup Karamel Gourmet',
    category: 'flavor',
    stock: 2500, // 2.5 Liter
    unit: 'ml',
    minStock: 800,
    costPerUnit: 90, // Rp 90 / ml
    lastRestockDate: '2026-11-12',
  },
  {
    id: 'ing-6',
    name: 'Matcha Powder Pure Grade',
    category: 'other',
    stock: 650, // 650 gram
    unit: 'gr',
    minStock: 400,
    costPerUnit: 180, // Rp 180 / gr
    lastRestockDate: '2026-11-14',
  },
  {
    id: 'ing-7',
    name: 'Paper Cup Dingin 12oz',
    category: 'packaging',
    stock: 120, // 120 pcs (menipis!)
    unit: 'pcs',
    minStock: 150, // batas 150 pcs -> memicu alert!
    costPerUnit: 650, // Rp 650 / pcs
    lastRestockDate: '2026-11-10',
  },
  {
    id: 'ing-8',
    name: 'Lid Strawless Plastik',
    category: 'packaging',
    stock: 340,
    unit: 'pcs',
    minStock: 150,
    costPerUnit: 250, // Rp 250 / pcs
    lastRestockDate: '2026-11-10',
  },
];

export const INITIAL_MENU_ITEMS: MenuItem[] = [
  {
    id: 'menu-1',
    name: 'Kopi Susu Beska Creamy',
    category: 'Signature Coffee',
    price: 22000,
    description: 'Espresso bold dipadukan fresh milk creamy, krimer spesial, dan gula aren legit.',
    imageUrl: 'https://images.unsplash.com/photo-1541167760496-1628856ab772?q=80&w=600&auto=format&fit=crop',
    available: true,
    recipe: [
      { ingredientId: 'ing-1', amount: 18 }, // 18 gr beans (~1 double shot espresso)
      { ingredientId: 'ing-2', amount: 100 }, // 100 ml fresh milk
      { ingredientId: 'ing-3', amount: 20 }, // 20 ml gula aren
      { ingredientId: 'ing-4', amount: 15 }, // 15 gr krimer
      { ingredientId: 'ing-7', amount: 1 }, // 1 cup
      { ingredientId: 'ing-8', amount: 1 }, // 1 lid
    ],
  },
  {
    id: 'menu-2',
    name: 'Beska Aren Latte',
    category: 'Signature Coffee',
    price: 20000,
    description: 'Kopi susu klasik manis gurih dengan cita rasa gula aren khas BeskaBean.',
    imageUrl: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?q=80&w=600&auto=format&fit=crop',
    available: true,
    recipe: [
      { ingredientId: 'ing-1', amount: 18 },
      { ingredientId: 'ing-2', amount: 120 },
      { ingredientId: 'ing-3', amount: 25 },
      { ingredientId: 'ing-7', amount: 1 },
      { ingredientId: 'ing-8', amount: 1 },
    ],
  },
  {
    id: 'menu-3',
    name: 'Iced Americano Beska',
    category: 'Classic Coffee',
    price: 18000,
    description: 'Double shot espresso murni dari biji sangrai Palembang disajikan dingin segar.',
    imageUrl: 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?q=80&w=600&auto=format&fit=crop',
    available: true,
    recipe: [
      { ingredientId: 'ing-1', amount: 20 },
      { ingredientId: 'ing-7', amount: 1 },
      { ingredientId: 'ing-8', amount: 1 },
    ],
  },
  {
    id: 'menu-4',
    name: 'Caramel Macchiato',
    category: 'Classic Coffee',
    price: 25000,
    description: 'Perpaduan espresso kaya rasa, susu segar, dan drizzle sirup karamel impor.',
    imageUrl: 'https://images.unsplash.com/photo-1485808191679-5f86510681a2?q=80&w=600&auto=format&fit=crop',
    available: true,
    recipe: [
      { ingredientId: 'ing-1', amount: 18 },
      { ingredientId: 'ing-2', amount: 120 },
      { ingredientId: 'ing-5', amount: 25 },
      { ingredientId: 'ing-7', amount: 1 },
      { ingredientId: 'ing-8', amount: 1 },
    ],
  },
  {
    id: 'menu-5',
    name: 'Matcha Creamy Latte',
    category: 'Non-Coffee',
    price: 24000,
    description: 'Matcha kualitas tinggi berpadu dengan susu segar lembut dan krimer.',
    imageUrl: 'https://images.unsplash.com/photo-1536256263959-770b48d82b0a?q=80&w=600&auto=format&fit=crop',
    available: true,
    recipe: [
      { ingredientId: 'ing-6', amount: 15 },
      { ingredientId: 'ing-2', amount: 130 },
      { ingredientId: 'ing-4', amount: 10 },
      { ingredientId: 'ing-7', amount: 1 },
      { ingredientId: 'ing-8', amount: 1 },
    ],
  },
];

export const INITIAL_ORDERS: Order[] = [
  {
    id: 'ORD-20261121-001',
    timestamp: '2026-11-21 14:15:20',
    cashierName: 'Barista Anas',
    paymentMethod: 'qris',
    totalAmount: 64000,
    totalHPP: 25680,
    items: [
      {
        menuItemId: 'menu-1',
        menuItemName: 'Kopi Susu Beska Creamy',
        quantity: 2,
        unitPrice: 22000,
        subtotal: 44000,
        hppPerUnit: 8460,
      },
      {
        menuItemId: 'menu-2',
        menuItemName: 'Beska Aren Latte',
        quantity: 1,
        unitPrice: 20000,
        subtotal: 20000,
        hppPerUnit: 8760,
      },
    ],
  },
  {
    id: 'ORD-20261121-002',
    timestamp: '2026-11-21 15:40:11',
    cashierName: 'Kasir UPN',
    paymentMethod: 'cash',
    totalAmount: 42000,
    totalHPP: 13760,
    items: [
      {
        menuItemId: 'menu-3',
        menuItemName: 'Iced Americano Beska',
        quantity: 1,
        unitPrice: 18000,
        subtotal: 18000,
        hppPerUnit: 5300,
      },
      {
        menuItemId: 'menu-5',
        menuItemName: 'Matcha Creamy Latte',
        quantity: 1,
        unitPrice: 24000,
        subtotal: 24000,
        hppPerUnit: 8460,
      },
    ],
  },
];

export const INITIAL_OPNAME_RECORDS: StockOpnameRecord[] = [
  {
    id: 'OPN-20261118-01',
    date: '2026-11-18 21:00',
    ingredientId: 'ing-1',
    ingredientName: 'Biji Kopi House Blend (Palembang Roast)',
    unit: 'gr',
    systemStock: 5200,
    physicalStock: 5150,
    difference: -50,
    notes: 'Penyusutan wajar kalibrasi grinder harian',
    performedBy: 'Barista Anas',
  },
  {
    id: 'OPN-20261118-02',
    date: '2026-11-18 21:05',
    ingredientId: 'ing-2',
    ingredientName: 'Susu UHT Fresh Milk',
    unit: 'ml',
    systemStock: 14000,
    physicalStock: 13800,
    difference: -200,
    notes: 'Tumpah saat foaming susu',
    performedBy: 'Barista Anas',
  },
];

