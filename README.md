# BESKABEAN-POS
Sistem Stock Opname User-Friendly dan Terintegrasi antara Produk Terjual dengan Pemakaian Bahan Baku Disertai Prediksi Cerdas untuk Optimalisasi HPP UMKM di Outlet Beskabean UPN Veteran Jakarta

## Akses Database untuk Anggota Tim

Setiap anggota tim perlu akses ke proyek Supabase dari pemilik proyek dan mengatur koneksi backend secara lokal setelah clone repository:
Salin `.env.example` menjadi `.env.local` di folder utama repo. Jangan commit `.env.local` ke GitHub.
Jalankan `npm install`, lalu `npm run dev` dan buka `http://localhost:3000`.
Jangan commit `.env.local` atau membagikan connection string karena berisi kredensial database. Jika password mengandung karakter khusus seperti `@`, `#`, atau spasi, URL-encode password tersebut. Untuk deployment, atur variabel tersebut di environment hosting.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `src/app/page.tsx`. The page auto-updates as you edit the file.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
