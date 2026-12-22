# PROGRESS — Dunia Bebas

Kemaskini terakhir: 22 Disember 2026

## Status: FASA 1 siap, menunggu "teruskan" daripada Abang Mie

### FASA 1 — Asas ✅
- Projek: TypeScript + Vite 8 + Three.js r188 + Rapier 0.21 (fizik). TypeScript 5 (TS 7 rosak semasa dipasang di Windows).
- Watak pemain low-poly dengan animasi jalan/lari/lompat; Rapier character controller (naik bahu jalan, cerun, tak tembus dinding).
- Kamera orang ketiga dengan perlanggaran; FOV melebar bila lari pecut.
- Bandar rekaan "Seri Bayu" (12 blok): deretan rumah kedai berwarna pastel dengan kaki lima dan papan tanda asli, Restoran Mamak dengan meja di luar, masjid berkubah, Dataran dengan air pancut, hotel dan kolam, kondominium, menara pejabat, persiaran pantai, pantai berpasir, laut beralun, Menara Kembar rekaan dan gunung di latar.
- Langit fizikal + matahari senja (18:40, tetap) + IBL + kabus.
- Preset Rendah/Sederhana/Tinggi/Ultra; dikesan automatik daripada nama GPU; disimpan dalam localStorage.
- Resolusi dinamik (abaikan frame >100ms supaya tab yang dihadkan tak turunkan resolusi).
- Render ikut refresh rate skrin (rAF), fizik fixed 60Hz + interpolasi, had FPS pilihan (30/60/120/144).
- Kaunter FPS (F3): FPS, ms, Hz skrin, preset, resolusi, skala, draw call, segi tiga, GPU.
- HUD: jam, duit, nama lokasi ikut zon, bar nyawa & stamina (stamina berkurang bila lari pecut).
- Peringatan guna GPU NVIDIA jika browser guna grafik terbina.

### FASA 1.1 — Rupa lebih realistik (permintaan Abang Mie: "jangan nampak blok macam Minecraft")
- Watak baru (`src/characters/humanoid.ts`): bentuk manusia licin daripada kapsul, sfera dan lathe, dengan muka (mata, kening, hidung, bibir, telinga), rambut (pendek/panjang/botak/tudung) dan badan lelaki/perempuan. Semua bahagian digabung jadi **satu SkinnedMesh dengan 11 tulang**, jadi setiap watak perlu satu draw call sahaja. Ini asas untuk NPC ramai.
- `HumanAnimator` dikongsi pemain dan NPC (jalan, lari, lompat, rehat).
- Menara moden: bucu bulat (`roundedPrism`), tingkat berundur, tebing lantai setiap tingkat, sirip kaca, tembok parapet, mahkota dan menara tirus, serta kaki bangunan digelapkan (AO palsu).
- Rumah kedai: bumbung genting condong, tembok hadapan berhias dan cornice antara tingkat.
- Gunung kon tajam diganti dengan bukit bulat beralun. Batang pokok dan tiang lampu lebih licin. Bloom dan cahaya matahari dikurangkan supaya tak terlalu terang.

### Permintaan untuk fasa akan datang
- **FASA 3: NPC ramai.** Guna `buildHumanoid` dengan rupa rawak (kulit, baju, rambut, tudung, lelaki/perempuan). Sasaran mengikut preset: Rendah ~40, Sederhana ~80, Tinggi ~150, Ultra ~250 NPC aktif. Gunakan LOD (animasi dan kemaskini dikurangkan untuk NPC jauh) dan object pooling.

### Ujian FASA 1
- `npm test`: 19 ujian lulus (fixed timestep, had FPS, kesan GPU, refresh rate, resolusi dinamik, seed, zon).
- `npm run build`: berjaya. Tiada ralat dalam console.
- Ujian perlanggaran automatik: melintas jalan, naik bahu jalan, berhenti di depan kedai, lompat/mendarat, berjalan ke laut hingga sempadan.
- Ujian ketahanan: 10 minit masa game disimulasi (gerak, pecut, lompat, render). Heap JS 51.8 → 50.8 MB, geometri GPU 43 → 44, tiada crash.

### Prestasi yang diukur (benar, bukan anggaran)
Diukur di Laptop L dalam browser panel app Claude, yang menggunakan **GPU AMD Radeon terbina (bukan RTX 3050 Ti)**.
Kaedah: render berturut-turut + tunggu GPU siap (`readPixels`), skala 100%.

| Preset | Resolusi | Pandangan bandar | Pandangan pantai |
|---|---|---|---|
| Rendah | 960×720 | 2.5 ms (~398 FPS) | 1.9 ms (~538 FPS) |
| Sederhana | 1200×900 | 5.2 ms (~194 FPS) | 4.3 ms (~232 FPS) |
| Tinggi | 1280×960 | 8.2 ms (~122 FPS) | 7.3 ms (~138 FPS) |
| Ultra | 1280×960 (had saiz tetingkap) | 8.5 ms (~118 FPS) | 7.9 ms (~126 FPS) |

Bilangan: 65–68 draw call, ~90 ribu segi tiga, 438 pelanggar fizik.

Selepas FASA 1.1 (bangunan dan watak terperinci), GPU AMD terbina yang sama, tinggi render 1080:

| Preset | Resolusi | Jalan | Pandangan udara |
|---|---|---|---|
| Rendah | 603×720 | 3.8 ms (~262 FPS) | 2.4 ms (~419 FPS) |
| Sederhana | 754×900 | 5.9 ms (~170 FPS) | 4.8 ms (~209 FPS) |
| Tinggi | 905×1080 | 7.7 ms (~129 FPS) | 8.4 ms (~119 FPS) |

Setiap frame ~47 draw call. Segi tiga: ~134 ribu (Rendah) hingga ~240 ribu (Tinggi).

**Belum diuji:**
- Laptop L dengan GPU NVIDIA RTX 3050 Ti pada 1080p dalam Chrome/Edge biasa.
- Laptop D (i5-4210U, Cutefish/Debian 13). Belum diuji langsung.
- FPS sebenar dalam gelung rAF: panel browser app dihadkan kepada <3 frame sesaat (halaman kosong pun 0.4), jadi angka di atas diukur terus.

### Isu diketahui / nota
- Saiz JS ~5 MB (1.8 MB gzip), kebanyakannya Rapier WASM. Boleh dipecahkan kemudian.
- Waktu dan matahari tetap pada 18:40. Waktu siang/malam sebenar akan dibuat dalam FASA 3.
- Kepadatan pokok, bangunan jauh dan butiran laut hanya berubah selepas muat semula (ada butang dalam menu).
- Repo: https://github.com/mohdrozaimi205/DuniaBebas (awam)
- Main di: https://mohdrozaimi205.github.io/DuniaBebas/
- Terbit automatik: `.github/workflows/deploy.yml`. Setiap push ke `main` akan jalankan ujian, build dan terbit ke Pages.
- Git dan GitHub CLI dipasang di Laptop L. Repo guna `core.longpaths=true` sebab laluan folder panjang.

## Seterusnya
1. Abang Mie uji di Laptop L (Chrome, GPU NVIDIA) dan Laptop D, kemudian laporkan FPS (F3).
2. FASA 2: kenderaan (kereta, motosikal, bot), curi, pandu, trafik asas.

## Cara jalankan
```
npm install
npm run dev      # buka http://localhost:5173
npm test
npm run build    # hasil dalam dist/
```
