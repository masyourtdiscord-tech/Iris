<p align="center"><img src="app/icon.png" width="128" alt="Iris logosu"></p>

# Iris

Iris, Kontra silah ve bıçak skinleri için Photoshop benzeri masaüstü çizim uygulaması (Windows, Electron).
35 CS2 silahının ve 22 CS2 bıçağının şablonu içinde gelir (yerel kurulumda CB Models 2026'nın 40 şablonu da). Katmanlarla çizersin, fotoğraf ve kendi fırçalarını eklersin, sonucu canlı 3D'de görürsün.
Bitince Blender'a hazır doku haritalarını dışa aktarırsın.

## Özellikler

- **Tüm silahların ve bıçakların şablonu.** 35 silah ve 22 bıçak (Karambit, M9 Bayonet, Butterfly, Talon…), her birinin sol ve sağ yüzü var. Her yüzde üç katman bulunur:
  - parça haritası: tıklayınca o parça seçilir;
  - şablon çizgileri;
  - gölge görünümü.
- **Katmanlar.**
  - 17 karışım modu, opaklık, gizle/göster, kilit, saydamlık kilidi;
  - kırpma maskesi; aşağı birleştirme, görünenleri birleştirme;
  - sürükleyerek sıralama;
  - katman stili: kontur, dış parıltı, gölge, renk kaplama.
- **Malzeme.** Her katmanın bir malzemesi var: boya, lake, metal, altın kakma, krom, kauçuk, ahşap, gravür, neon ya da özel.
  Bu malzemeler 3D önizlemede görünür ve dışa aktarılan haritalara yazılır:
  - metal / pürüzlülük / vernik,
  - kabartma,
  - ışıma.
- **Araçlar.** Kısayollar Photoshop'takiyle aynıdır.

  | Grup | Araçlar |
  |---|---|
  | Boyama | fırça (B), silgi (E), klonlama damgası (S), parmak (R), soldurma / yakma (O) |
  | Dolgu | degrade ve boya kovası (G): renk, desen ya da tüm parça |
  | Seçim | dikdörtgen / elips (M), serbest ve çokgen kement (L), parça seç / sihirli değnek (W) |
  | Düzenleme | taşı (V), serbest dönüştür (Ctrl+T) |
  | Diğer | damlalık (I), metin (T), şekil (U), el (H), yakınlaştır (Z) |
- **Parçaya kilitle.** Fırça, boyamaya başladığın silah parçasının dışına taşmaz.
- **Fırçalar.**
  - 13 hazır fırça;
  - PNG / JPG'den fırça;
  - Photoshop **.abr** içe aktarma (v1, v2, v6, v10 örnek fırçalar);
  - "seçimden fırça tanımla";
  - fırça ayarları: aralık, açı, yuvarlaklık, boyut / açı / opaklık titreşimi, saçılma, kalem basıncı.
- **Desenler.** 10 hazır desen (karbon, petek, kamuflaj, fırçalanmış metal, elmas plaka…). Görselden ya da seçimden yeni desen eklenebilir.
- **Ayarlamalar ve filtreler.** Hepsinde canlı önizleme var.
  - Ayarlamalar: parlaklık / kontrast, ton / doygunluk, düzeyler, renk dengesi, siyah beyaz, negatif, renk tonu.
  - Filtreler: gauss bulanıklığı, keskinleştirme, gürültü, kabartma, pikselleştirme.
- **Fotoğraf ekleme.** Sürükle-bırak, Ctrl+V ya da Dosya → Fotoğraf Yerleştir. Fotoğraf yeni bir katman olur ve serbest dönüştürme açılır.
- **Yüzler arası aynalama.** Sol yüzü sağa aynalayabilir ya da tek bir katmanı diğer yüze kopyalayabilirsin. Metinler ters dönmez.
- **Canlı 3D önizleme (F3).** Blender kitiyle aynı projeksiyonu kullanır. FPS görünümü ve üç ışık seçeneği var.
- **Geçmiş ve proje.** Geçmiş panelinden istediğin adıma dönebilirsin. Proje `.kskin` dosyasına kaydedilir; katmanlar korunur.
- **Silah parçalarına ayırma (Ctrl+Shift+K).** Bir katmanı ayrı katmanlara böler: dipçik, gövde, namlu, şarjör, kabza, dürbün, sürgü… Modelde gövdeyle tek parça olan dipçik, ayarlanabilir bir kesme noktasıyla ayrılır. Başka bir yeri ayırmak için Seçimi Yeni Katmana Kes (Ctrl+Shift+J) kullanılır.
- **Katman stili.** Photoshop'taki gibi efekt listesi var ve her efektin kendi ayarları bulunur:
  - eğim ve kabartma, kontur (dışarıda / içeride / ortada);
  - iç gölge, iç parıltı;
  - renk, degrade ve desen kaplama;
  - dış parıltı, gölge;
  - hazır stiller: altın, krom, neon, gravür, çıkartma.
- **Fırça efektleri.**
  - Mod: çoğalt, bindirme, renk gibi karışım modları.
  - Renk dinamiği: ton, doygunluk, parlaklık ve ön plan / arka plan titreşimi.
  - Doku: desenle dokulu fırça.
- **Ek filtreler.**
  - Hareket bulanıklığı, dalga, glitch, kenar bul, posterleştir, eşik.
  - Skin için kenar aşınması ve kir / eskitme.
- **Normal resim.** Dosya → Yeni Boş Resim ile istenen ölçüde belge açılır (en fazla 8192 px); hazır ölçüler ve arka plan seçimi var. Resim dosyaları doğrudan açılabilir. Görüntü Boyutu ve Tuval Boyutu ile ölçü değiştirilir. Sonuç PNG, JPG ya da WebP olarak kaydedilir.
- **Tema.** Orta gri (Photoshop klasik, varsayılan), koyu ya da açık.
- **Dışa aktarma.** Şu dosyalar çıkar:
  - `skin`, `mtl`, `yukseklik`, `isima` ve `skin_bulanik` haritalarının `_SOL` / `_SAG` sürümleri;
  - `blender_uygula.py`;
  - modelin OBJ'si.

  Klasör Blender'da tek başına çalışır.

### v0.3'te gelenler

- **Katman grupları, katman maskeleri ve ayarlama katmanları.**
  - Gruplar iç içe olabilir. Ctrl+tık ile çoklu seçilir, sürükleyerek gruba atılır, gruplar açılıp kapanır.
  - Maske siyahla gizler, beyazla gösterir. `\` tuşu maskeyi düzenler; maskeler aç / kapa / uygula / sil seçenekleri var.
  - Ayarlama katmanları altındaki her şeyi bozmadan değiştirir: ton / doygunluk, düzeyler, parlaklık / kontrast, renk dengesi, siyah beyaz, negatif, posterleştir, eşik. Ayarları sonradan da değiştirilebilir.
- **Dönüştürme.** Serbest dönüştürmenin yanında perspektif ve çarpıtma (4×4 ızgara, hazır kemer / bayrak / şişkinlik) var.
- **Kalem aracı (P).** Bezier yollar çizilir. Yol konturlanır, doldurulur, seçime çevrilir ya da üstüne metin yazılır (yol üzerinde metin).
- **Degrade düzenleyici.** Durakları sürüklenir, renk ve opaklık durakları ayarlanır, hazır ve kendi degradelerin kaydedilir.
- **Görünüm.** Tuval döndürme (R), cetveller (Ctrl+R), kılavuzlar (cetvelden sürükle), ızgara (Ctrl+') ve hepsine yapışma.
- **Canlı simetri.** Fırça aynı yüzde, diğer yüzde ya da ikisinde birden aynalanarak çizer.
- **3D modelin üstüne boyama.** 3D önizlemede “Boya” açılınca fırça doğrudan modelin üstünde çalışır.
- **Render ve döner tabla videosu.** 3D önizlemeden saydam arka planlı PNG render ve MP4 / WebM döner tabla videosu alınır.
- **Roblox için dışa aktarma (Ctrl+Shift+R).**
  - İki yüz tek atlasta toplanır (1024 ya da 512 px).
  - SurfaceAppearance haritaları çıkar: ColorMap, MetalnessMap, RoughnessMap, NormalMap.
  - OBJ'nin UV'leri bu atlasa göredir. Roblox'un 20.000 üçgen sınırı için mesh otomatik parçalara bölünür.
  - Boy stud cinsinden ayarlanır. Klasöre Türkçe kurulum notu (`ROBLOX_KURULUM.txt`) yazılır.
- **Otomatik kaydetme ve kurtarma.** Birkaç dakikada bir arka planda yedek alınır. Uygulama düzgün kapanmazsa sonraki açılışta kurtarma önerilir.
- **Otomatik güncelleme.** Kurulu uygulama yeni sürümü GitHub Releases'tan indirir ve “Yeniden başlat ve güncelle” der. Yardım → Güncellemeleri Denetle ile elle de denetlenir.
  - Bunun çalışması için repo herkese açık olmalı ve sürüm GitHub Releases'a `latest.yml` ile yüklenmeli: `npm run dist` sonrası `dist/` içindeki kurulum `.exe`'si, `.blockmap` ve `latest.yml` sürüme eklenir. Gizli repoda güncelleyici sürümü göremez.
- **Diller.** Türkçe, English, Русский, Deutsch (Görünüm → Dil ya da açılış ekranı). Seçim hatırlanır.
- **Kısayol özelleştirme.** Yardım → Kısayolları Özelleştir: araç tuşları ve menü kısayolları değiştirilebilir.

### v0.3.1'de gelenler

- **Bağlı ayna.** Bir yüzü diğerine aynaladığında o yüz canlı ayna olur: kaynak yüzde yaptığın her şey 3D'ye, dışa aktarıma ve kayda kendiliğinden gelir. Aynalanan yüzü kendin düzenlersen bağlantı kopar ve yüz bağımsız olur. Bağlantı projeyle birlikte kaydedilir.
- **Düz çizgi.** Fırça, silgi ve benzer araçlarda Ctrl + sürükle düz çizgi çeker (Shift ile 45° adım). Shift + tık son noktadan düz çizgi çekmeye devam eder.
- **Seçimin içine yerleştirme.** Seçim varken fotoğraf eklersen fotoğraf seçimi kaplar ve seçimden bir katman maskesi alır (Photoshop'taki "İçine Yapıştır").
- **Sihirli değnek.** Varsayılan olarak tüm katmanlara bakar. Aktif katman tıklanan yerde boşsa kendiliğinden tüm katmanlara bakar.
- **3D renkleri.** 3D önizleme rengi soldurmayan "Neutral" ton eşlemesine geçti; doygun renkler artık soluk görünmez.
- **CB Models 2026.** 33 silah ve 7 bıçak ayrı bir bölümde. Roblox görünüm modellerinden `tools/roblox-viewmodels.mjs` ile üretilir (bıçaklar otomatik hizalanır). Bu modeller başka bir oyuna ait olduğu için repoya konmaz (`.gitignore`); uygulama klasörü olmayan şablonları listelemez.
- **Dil.** İlk açılışta arayüz İngilizce. Metin ayıklayıcı artık JavaScript'i ayrıştırarak çalışıyor (acorn), kaçan metin kalmıyor.
- **Döner tabla videosu.** Donanım kodlayıcı boş video döndürürse WebM ile kendiliğinden yeniden dener.
- **Yeni logo.**
- **Odaklı test.** `electron . --selftest=<ad>` yalnızca `app/renderer/js/<ad>.js` dosyasındaki `run(S)` testini çalıştırır.

Çeviri metinleri `app/renderer/i18n/` altında. Arayüze yeni metin eklenince `node tools/i18n-extract.mjs` metin listesini (`source.json`) yeniler; eksik çeviriler `en/ru/de.json` dosyalarına eklenir.

## İndirme

Kullanmak için GitHub'daki [Releases](https://github.com/masyourtdiscord-tech/Iris/releases) sayfasından `Iris-Setup-<sürüm>.exe` dosyasını indirip kur. Kurulum gerektirmeyen `Iris-<sürüm>-Tasinabilir.exe` de var. Kurulu uygulama yeni sürümleri kendisi indirir.

Kaynaktan çalıştırmak için Node.js 20 veya üstü gerekir. Electron ilk `npm start` ya da `npm test` sırasında kendini indirir:

```powershell
git clone https://github.com/masyourtdiscord-tech/Iris.git
cd Iris
npm install
npm start
```

### Yeni sürüm yayınlama

1. `package.json` içindeki `version` değerini artır (örneğin 0.3.0 → 0.3.1) ve `npm test` çalıştır.
2. `npm run dist` komutunu çalıştır.
3. GitHub'da Releases → Draft a new release sayfasını aç. Etiket `v<sürüm>` olsun (örneğin `v0.3.1`).
4. `dist/` içindeki üç dosyayı sürüme ekle: `Iris-Setup-<sürüm>.exe`, `Iris-Setup-<sürüm>.exe.blockmap` ve `latest.yml`. İstersen taşınabilir `Iris-<sürüm>-Tasinabilir.exe` dosyasını da ekle.
5. Yayınla. Kurulu uygulamalar açılışta yeni sürümü bulur, indirir ve "Yeniden başlat ve güncelle" der.

Not: Otomatik güncellemenin çalışması için repo herkese açık olmalı. Gizli repoda uygulama sürümleri göremez.

## Çalıştırma

```powershell
npm install
npm start
```

## Test

```powershell
npm test
```

Test, uygulamayı gerçek araçlarla sürer:
- kova, parça seçimi, fırça, silgi, parmak;
- metin, kırpma maskesi, fotoğraf + dönüştürme;
- geri al / yinele, aynalama, 3D önizleme;
- dışa aktarma, kaydedip yeniden açma;
- `.abr` okuma;
- gruplar, maskeler, ayarlama katmanları, perspektif / çarpıtma, kalem ve yol üzerinde metin;
- cetvel, kılavuz, ızgara yapışması, tuval döndürme, simetri;
- 3D üstüne boyama, render, döner tabla videosu, Roblox dışa aktarma;
- otomatik yedek ve kurtarma, özel kısayollar, dört dil;
- hız ölçümü (boyama, imleç, yakınlaştırma fps).

Ekran görüntüleri `selftest/` klasörüne yazılır.

## Kurulum dosyası

```powershell
npm run dist
```

`dist/` altına kurulum (`Iris-Setup-<sürüm>.exe`, NSIS) ve taşınabilir `Iris-<sürüm>-Tasinabilir.exe` çıkar. Kurulum sihirbazının görselleri `build/` klasöründe. Ayarlar, fırçalar ve yedekler `%APPDATA%\Iris Skin Studio` klasöründe durur; eski `Kontra Skin Studio` klasörü ilk açılışta oraya kopyalanır.

## Şablonlar

`assets/guns/<silah>/` altında şu dosyalar var:
- `meta.json`: doku boyutu ve projeksiyon penceresi;
- `id_L/R.png`: parça haritası;
- `lines_L/R.png`, `shade_L/R.png`, `thumb.png`;
- `model.bin.gz`: 3D önizleme modeli.

Valve'ın CS2 silah OBJ'lerinden yeniden üretmek için:

```powershell
node tools/make-templates.mjs "C:\yol\weapon_obj_klasoru"
```

**Eşleme kuralı** (Kontra Blender kitleriyle aynı):
- OBJ'de X yan, Y yukarı, Z namlu yönüdür.
- Doku x'i z'den gelir: namlu ucu sol sayfada soldadır.
- Doku y'si y'den gelir.
- **SOL** sayfa silahın +X yüzüdür. **SAĞ** sayfa −X yüzüdür ve sağdan görüldüğü gibi çizilir (namlu sağda).

AK-47, AWP ve M4A1-S, mevcut kitlerle uyumlu kalsın diye kitlerdeki pencereleri birebir kullanır.

Bıçaklar cs2_bicaklar.blend dosyasından gelir. Blender betiği her bıçağı pozlanmış, ortalanmış ve inç ölçeğinde OBJ olarak çıkarır. Bıçaklar Z ekseni etrafında 180° döndürülür; böylece sırt yukarıda, uç da namlu gibi +Z yönünde olur:

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b "C:\yol\cs2_bicaklar.blend" --python tools/knives-from-blend.py -- "C:\yol\obj_inch"
node tools/make-templates.mjs "C:\yol\obj_inch"
```

Betik OBJ'leri `--` sonrasında verilen klasöre yazar; klasör verilmezse .blend dosyasının yanındaki `obj_inch` klasörünü kullanır. `index.json` birleştirilerek güncellenir; bu yüzden silahlar ve bıçaklar ayrı ayrı üretilebilir.

## Telif

Silah ve bıçak şablonları (`assets/guns`) Valve'ın Counter-Strike 2 modellerinden üretildi. Bu modellerin hakları Valve Corporation'a aittir. Iris bir Valve ürünü değildir ve Valve ile bir bağlantısı yoktur. Hak sahibi isterse bu dosyalar repodan kaldırılır.
