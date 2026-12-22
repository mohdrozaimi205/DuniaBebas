# PROGRESS — Dunia Bebas

Kemaskini terakhir: 22 Disember 2026

## Status: FASA 2 siap, menunggu "teruskan" daripada Abang Mie

### FASA 2 — Kenderaan ✅
- **Data modular** `src/data/vehicles.json`: 8 jenis kenderaan (sedan, hatch, SUV, teksi, pikap, van, motosikal kapcai, bot laju) dengan saiz, jisim, kuasa enjin, had laju, brek, stereng, roda dan senarai warna. Jenis baru boleh ditambah di sini sahaja. Data disemak oleh `validateSpec`.
- **Model licin dijana kod** (`src/vehicles/models.ts`): profil sisi bulat, badan melengkung (tumblehome), normal licin, lubang tayar, cermin gelap, lampu, roda dengan rim. Teksi dua-tona dengan papan tanda bumbung. Cat clearcoat pada preset Tinggi/Ultra.
- **Pemanduan sebelah kanan** (Malaysia): pemandu dan pintu di sebelah kanan.
- Semua kenderaan dilukis dengan InstancedMesh: 3 draw call bagi setiap jenis + 1 untuk semua roda.
- **Fizik** (`src/vehicles/vehicle.ts`):
  - Kereta & motosikal guna pengawal roda Rapier (suspensi, geseran, brek tangan untuk drift).
  - Motosikal kekal tegak dan condong ikut selekoh. Ada pembetul junam supaya tak buat wheelie sampai terbalik.
  - Kereta terbalik akan ditegakkan semula selepas 2.5 saat.
  - Bot: apungan 4 titik ikut formula ombak yang sama dengan shader laut, tujahan dari buritan, rintangan sisi (lunas), tertambat di jeti bila tiada pemandu.
  - Kerosakan ikut hentaman. Asap bila nyawa kenderaan < 45%. Enjin mati bila nyawa 0 atau kereta masuk air dalam.
- **Curi / masuk / keluar** (F):
  - Kereta berkunci: animasi pecah tingkap, bunyi kaca, penggera berbunyi 25 saat.
  - Motosikal: "hidupkan wayar".
  - Kenderaan trafik: rampas. Kereta berhenti, pemandu ditarik keluar, menjerit (sari kata, cth "Hoi! Kereta aku!") dan lari menjauhi pemain.
  - Keluar hanya bila perlahan (< 22 km/j). Sistem cari tempat kosong di sisi/belakang/depan. Keluar dari bot terus ke jeti jika berdekatan.
- **Peristiwa jenayah** (`src/core/events.ts`): `curi_kenderaan`, `rampas_kenderaan`, `langgar_kenderaan` direkod dengan kedudukan & masa. FASA 5 (polis & tahap dikehendaki) akan guna ini.
- **Trafik AI** (`src/vehicles/traffic.ts`):
  - Graf jalan ikut grid bandar, pandu di lorong kiri.
  - Belok rawak di simpang dan perlahan sebelum membelok.
  - Brek bila ada kenderaan atau pemain di depan. Hon bila tersekat lama.
  - Undur sendiri bila tersangkut. Yang rosak atau tersangkut jauh dari pemain diletak semula.
  - Lampu dihidupkan (waktu senja).
  - Jumlah ikut preset: Rendah 8, Sederhana 14, Tinggi 20, Ultra 28. Kenderaan diletak 10–22 ditambah 4 di tepi Jalan Pantai berhampiran tempat mula.
- **Kamera kejar**: jarak ikut saiz kenderaan, kembali ke belakang kenderaan bila tetikus tak digerakkan, FOV melebar ikut laju.
- **HUD**: meter laju km/j, nama kenderaan, bar nyawa kenderaan, arahan F, sari kata.
- **Bunyi** (`src/audio/sfx.ts`, Web Audio, tiada fail): enjin (nada ikut gear/laju), hon (H), penggera berkurang ikut jarak, kaca pecah, pintu, hentaman, hon trafik.
- **Dunia**:
  - Jeti kayu di x=0 (sejajar bukaan pagar persiaran) dengan 3 bot.
  - Dasar laut menjunam ke -5 m selepas z=160 supaya bot boleh terapung. Sempadan laut dibuka ke z=620.
  - Pemain berjalan kaki tak boleh masuk air dalam. Jika tenggelam, pemain dibawa ke pantai.
- Kawalan: W/S pecut/brek-undur, A/D stereng, Space brek tangan, H hon, L lampu, F keluar.

### Ujian FASA 2
- `npm test`: 26 ujian lulus. Ujian baru: data kenderaan sah dan mengesan data rosak, graf jalan simetri, lorong kiri, julat ketinggian ombak.
- `npm run build`: berjaya. Tiada ralat dalam console semasa main.
- Ujian simulasi automatik (fizik dijalankan terus tanpa render):
  - Trafik 3 minit: 0.4% masa di luar jalan, tiada tersangkut kekal, tiada terbalik. 0.21–0.26 ms bagi setiap langkah fizik (14 kenderaan trafik).
  - Curi kereta diletak: pecah tingkap → penggera → peristiwa `curi_kenderaan` → memandu. 0–100 km/j dalam 4.7 saat.
  - Rampas kereta trafik: kereta berhenti 3.7 m di depan pemain (tanpa undur) → pemandu lari + sari kata → peristiwa `rampas_kenderaan`.
  - Motosikal: dicuri, ditunggang, penunggang duduk dan condong.
  - Bot: naik dari jeti, 56 km/j, membelok, terapung stabil.
  - Keluar kenderaan: pemain diletak di tepi kenderaan dan boleh berjalan semula.

### Prestasi FASA 2 (diukur benar)
GPU AMD Radeon terbina (bukan NVIDIA), panel browser app Claude, pandangan Persiaran Pantai dengan kenderaan dan trafik:

| Preset | Resolusi | Masa render | Draw call | Segi tiga |
|---|---|---|---|---|
| Rendah | 603×720 | 2.7 ms (~370 FPS) | 52 | 228 ribu |
| Sederhana | 754×900 | 5.2 ms (~192 FPS) | 73 | 424 ribu |
| Tinggi | 905×1080 | 8.1 ms (~123 FPS) | 86 | 424 ribu |
| Ultra | 1142×1362 | 11.0 ms (~91 FPS) | 86 | 424 ribu |

**Belum diuji:** Laptop L dengan NVIDIA dalam Chrome/Edge biasa, dan Laptop D langsung.

### Had FASA 2 (jujur)
- **Saksi dan reaksi orang ramai** bila mencuri belum ada sebab belum ada NPC pejalan kaki. Akan dibuat dalam FASA 3 (NPC) dan FASA 5 (polis). Reaksi pemilik buat masa ini: pemandu yang dirampas menjerit dan lari, dan penggera berbunyi.
- **Radio dan minyak** belum dibuat. Dirancang untuk FASA 9 (radio perlukan muzik CC0).
- **Lampu isyarat** belum ada. Trafik kadang-kadang bergesel di simpang.
- **Berenang** belum ada.
- Kenderaan udara dan rel: FASA 9.
- Warna dua-tona teksi bercampur sedikit di garisan (kecerunan), bukan garisan tajam.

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
- Kepadatan pokok, bangunan jauh, butiran laut dan jumlah trafik hanya berubah selepas muat semula (ada butang dalam menu).
- Repo: https://github.com/mohdrozaimi205/DuniaBebas (awam)
- Main di: https://mohdrozaimi205.github.io/DuniaBebas/
- Terbit automatik: `.github/workflows/deploy.yml`. Setiap push ke `main` akan jalankan ujian, build dan terbit ke Pages.
- Git dan GitHub CLI dipasang di Laptop L. Repo guna `core.longpaths=true` sebab laluan folder panjang.

## Seterusnya
1. Abang Mie cuba curi dan pandu kenderaan di Laptop L (Chrome, GPU NVIDIA) dan Laptop D, kemudian laporkan FPS (F3).
2. FASA 3: bandar hidup. NPC ramai, siang/malam, cuaca, peta mini, bunyi bandar.

## Cara jalankan
```
npm install
npm run dev      # buka http://localhost:5173
npm test
npm run build    # hasil dalam dist/
```
