# Değişiklikler

Her sürümde gelenler. En yeni sürüm en üstte.
Kaynak: README ve git geçmişi (`main` ve ayrıntılı geçmiş için `yerel-gecmis` dalı).

## 0.6.0 (2026-12-25)

- **Proje sekmeleri.** Birden çok proje aynı anda açık kalır, üstteki sekmelerle geçilir; her proje katmanlarını, geri alma adımlarını, seçimini, renklerini, yakınlığını ve 3D açısını bıraktığın gibi bulur. Ctrl+N yeni sekme, Ctrl+W kapat, Ctrl+Tab ve Ctrl+Shift+Tab gez; sekmeler sürüklenip sıralanır. Tek proje açıkken çubuk görünmez. Yeni ve Aç artık açık projenin yerine geçmez, soru yalnız kaydedilmemiş sekme ya da pencere kapanırken gelir. Kayıt, otomatik yedek ve kurtarma her projede ayrıdır; kopyalanan katman başka sekmeye yapıştırılır. Arka plandaki projeler sıkıştırılıp saklanır, Hafif modda hemen. Yeni sınamalar: `tabstest`, `doctabstest`.
- **Kurulum İngilizce.** Kurulum sihirbazı ve görseli her bilgisayarda İngilizce açılır; programın içindeki dil seçimi aynı.
- **CS:GO 2013 modelleri.** 31 silah ve 7 bıçağın eski modelleri şablon listesinde ayrı bir bölümde (yalnızca yerel kurulumda; herkese açık derlemeye girmez).
- **Kazıma (yüzeye oyma).** Katman → Kazıma (yüzeye oy)… bir katmandaki çizimi, yazıyı, deseni ya da resmi yüzeye oyar; grup seçiliyken gruptaki bütün boya katmanlarını. Derinlik, kenar yumuşaklığı, kenar biçimi (yumuşak, V, çanak) ve oyuk gölgesi sonradan değişir, pikseller aynı kalır. Resimlerde yalnız koyu ya da açık yerler oyulabilir. Oyuk 3D önizlemede ışıkla gerçek derinlik gibi görünür; Roblox NormalMap, Blender (`kazima_*.png`) ve Substance haritalarına girer. Aşınma oyukları silmez. Fırçanın Gravür malzemesi artık gerçekten oyar; eski projelerdeki gravür katmanları olduğu gibi kalır.
- **Kes, kopyala, yapıştır ve kısayollar.** Seçim yokken katmanın kendisi kopyalanır: grup, birden çok katman, maske, stil, yazı ve kazıma ayarıyla, başka projeye de. Yeni: Birleşik kopyala (Ctrl+Shift+C), Yerinde yapıştır (Ctrl+Shift+V), Ctrl + ok tuşları, seçimi ok tuşlarıyla kaydırma, Taşı aracında Alt ile sürükleyip çoğaltma. Seçim yokken Delete ve Ctrl+X katmanı alır. Maske düzenlenirken kopyala ve yapıştır maskede çalışır. Yazı kutularında Ctrl+V çalışır; kopyalayıp hemen yapıştırınca panodaki eski resim gelmez.
- **Düzeltmeler.** Açılamayan güvenlik kopyası artık silinmez, açılan kopya canlı aynasını korur. Aşınma, Dikiş ve Bake canlı aynayı koparmaz; aynalanan Bake katmanı metalin üstünü kapatmaz. Aşınma seviyeleri yazılamazsa "hazır" denmez, eski dosyaların üzerine sormadan yazılmaz. Aramada proje kartları çoğalmaz. Belge boyutu değişince kılavuzlar ve kalem yolu da değişir. Kes komutu metin katmanını bozmaz. Yazılamayan otomatik yedek yeniden denenir.
- **Dürbün camı.** AWP ve öteki dürbünlü silahlarda skin artık merceğin üstüne bulaşmaz: camlar 3D'de, Blender'da, Roblox ve Substance aktarımında koyu cam olarak kalır, 3D'de boyarken de boya almaz. Yeni sınama: `lenstest`.
- **Kod.** `app.js`'ten degrade düzenleyici (`gradients.js`), Bake komutu (`bakecmd.js`) ve silah parçası bulma (`gunparts.js`) ayrıldı, kullanılmayan kod çıkarıldı. Yeni sınama: `caretest`; `check-src` tanımsız adları da yakalar.

## 0.5.0 (2026-12-14)

Yeni boyama özellikleri, daha az bellek ve yayın öncesi temizlik.

### Yeni

- **Aşınma seviyeleri (CS'teki gibi).** Belge çubuğundaki Aşınma kaydırıcısı Fabrikadan Yeni → Savaş Görmüş arasında boyayı aşındırır: önce kenarlarda, sonra yüzeylerde çentikler. Hiçbir pikseli silmez, istediğin an geri çekilir (tek geri alma adımı). En alttaki katman (zemin) aşınmaz; bir katmanın sağ tık menüsünden "Aşınmasın" seçilebilir. Önizleme, 3D ve bütün dışa aktarmalar aşınmayı içerir. Dosya → Tüm Aşınma Seviyelerini Dışa Aktar… beş seviyeyi ayrı klasörlere yazar.
- **Substance Painter İçin Dışa Aktar (.spp).** Model, malzeme haritaları, her katman ayrı renk + maske ve Painter'da katmanlı projeyi kurup .spp olarak kaydeden bir betik.
- **Desen yerleşimi:** fırça ve kovada desen açısı ve 🎲 Rastgele yerleşim; Desen Kaplama stilinde açı ve kaydırma.
- **3D'de "🎮 Oyundaki gibi":** Roblox'a giden doku netliği ve malzemelerle önizleme. 3D önizleme serbest dönüştürmeyi de canlı izler.
- **Açılış ekranında proje kartları:** kaydedilen projenin küçük resmi, silahı ve ne zaman kaydedildiği; ✕ listeden kaldırır.
- **3D'de 💡 Işık:** ışığın yönü, yüksekliği, gücü ve rengi; yansımaların gücü ve açısı; pozlama; hazır ışıklar (Stüdyo, Karanlık, Sıcak). Ayarlar saklanır.
- **3D arka planına kendi resmin:** PNG / JPG seçilir, panele kırpılarak oturur; render ve video "Önizlemedeki gibi" seçilince resimle çıkar.
- **Fırçaya malzeme:** fırçanın Malzeme seçeneğinde Krom, Altın, Neon… seçilince darbe o malzemenin katmanına gider (yoksa açılır). Aynı fırçayla parlak krom ya da ışıyan boya.
- **🧵 Dikiş (yumuşak geçiş):** silahın üst ve alt yüzleri sol ve sağ yüzden katlanarak boyanır; iki yarı artık ortada sert bir çizgiyle buluşmaz, kenardan ortaya doğru yumuşakça birbirine geçer. 3D önizleme bunu modelin geometrisinden hesaplar; Roblox atlası ve Blender dışa aktarımı üst yüzler için ayrı üst sayfalar taşır (skin_ust_* / mtl_ust_*, UST_SOL / UST_SAG malzemeleri). Yan yüzler ve katmanlar değişmez. Belge çubuğundaki 🧵 Dikiş düğmesinden kapatılır.
- **Roblox ışıma:** ışıma artık gri bir EmissiveMask (Roblox'un EmissiveMaskContent alanı için); rengi ColorMap'ten gelir, kurulum notu EmissiveStrength / EmissiveTint ayarını anlatır.
- **Bake (gölge ve kenar):** Görüntü → Bake… silahın 3D modelinden gölge (AO), iç köşe koyuluğu ve kenar ışığı hesaplar; iki yüze de en üste iki katman olarak ekler (Çoğalt ve Ekran). Düz boya oyunda ve 3D'de şekil kazanır: oluklar, parça birleşimleri ve girintiler koyulaşır, kenarlar parlar. Hesap işlemcide yapılır (ekran kartı olmadan da aynı), bir yüz 1-5 sn sürer. Bake katmanları aşınmaz, malzeme haritalarına girmez, projeyle kaydedilir ve gücü opaklıklarıyla sonradan değişir. Bake yapılmışsa Kenar Aşınması gerçek kenarlardan, Kir gerçek köşe ve gölgelerden çalışır.
- **Bıçaklarda keskin kenar ayrı katman:** Silah parçalarına ayır, bıçağın kesici kenarını "Keskin kenar" katmanına ayırır. Kenar modelden bulunur: ağzın sırt kalınlığına göre inceldiği ve ağzın dışına değen şerit (ortadaki oluk ayrılmaz). Pencerede açılıp kapanır, şerit genişliği ayarlanır; yalnız yassı parçalar ağız sayılır, yuvarlak sap parçalarına kenar verilmez.
- **Kaydedilmemiş iş:** Yeni / Aç / kapatırken Kaydet · Kaydetme · İptal. "Kaydetme" denirse işin bir kopyası saklanır ve açılış ekranında "Kurtarılabilir çalışmalar" altında görünür (son 5).

### Değişen

- **Roblox dokuları:** renkler silahın kenarından dışarı taşırıldı (gri hale yok), cila pürüzlülüğe katıldı (parlak katmanlar oyunda da parlak), ışıyan katmanlar için EmissiveMap; kurulum notu "silah boyu" der.
- **Blender dışa aktarımı** üst / alt yüzlerde önizlemedeki katlamayı kullanır.
- **Dikişleri Eşitle** iki yarının buluştuğu orta çizgiyi eşitler.
- Seçenek çubuğu sığmayınca ‹ › okları çıkar; "Parçaya kilitle" boyutun hemen yanında.
- Hatalar kırmızı bir kutuda kalır, sonraki bildirim onları silmez; dışa aktarma ilerlemeyi gösterir.
- **Daha az bellek.** Boş bir katman, üzerine bir şey boyanana kadar hiç bellek tutmaz (yeni belgede, yeni katmanda, aynalanan boş katmanda). Doldur, Sil, Kontur, Kova, Degrade ve Şekil geri alma için tüm katmanı değil yalnız seçimin ya da parçanın kutusunu saklar; Kova ve Doldur da yalnız o kutuyu doldurur. Serbest dönüştürme ve taşıma, başlarken katmanın iki tam kopyasını almaz.
- Menü adları tek biçimde (yalnız ilk harf büyük: "Yeni katman", "Görüntü boyutu…"); aynı komutun iki yazımı ve iki çevirisi kalmadı. Eski projelerdeki varsayılan katman adları ("Arka Plan", ayar katmanları) açılınca yeni yazıma geçer.
- **Erişilebilirlik:** pencereler ekran okuyuculara pencere olarak tanıtılır, Tab tuşu açık pencerenin içinde kalır ve kapanınca odak eski yerine döner; klavyeyle gezerken odak halkası görünür; sistemde "hareketi azalt" açıksa geçişler kapanır; dar pencerelerde panel sütunu ve pencere satırları daralır. Katman Stili penceresi de diğerleriyle aynı pencere yapısını kullanır.
- Çeviri artık metin kutularının ipucu yazısını, görsel açıklamalarını (alt), seçenek gruplarını, düğme değerlerini ve pencere başlığını da kapsar.

### Düzeltmeler

- **AWP dürbünü:** dürbünün içini boyamak namluyu boyuyordu, namlunun boyası dürbünün içinde görünüyordu. Yukarı bakan iç yüzeyler (tüpün tabanı, ön halka, cam) üst yüz gibi aşağı katlanıp sayfada altlarındaki parçayı okuyordu. Katlama artık parçanın yan görünüşteki bandından çıkmaz, kenarında geri katlanır; 3D önizleme, 3D'de boyama, Roblox ve Blender dışa aktarımı aynı kuralı kullanır. Bütün silahlarda başka parçayı okuyan yüzeyler azaldı.
- Aynalanan yüzde degrade, desen, gölge ve eğim yönleri artık gerçekten aynalanıyor.
- Araçlar: Alt ile renk alma ön plan rengine gider; metin katmanı yeniden düzenlenir; döndürme ve çokgen kementte çift tık çalışır; Shift'li çizgi 45°'ye oturur; saydamlık kilidi karışım modlarını korur ve silgi arka plan rengiyle boyar; maskede gri kısmen gizler; büyük klon / yayma fırçası kare kesilmez; maske düzenlenirken filtreler maskeye uygulanır; hazır fırça ayarları kaydedilir; kısayol listesi özel kısayolları gösterir.
- Katmanlar: en alta sürükleme, boşa bırakma geçmişe yazılmaz, gizli üst katman birleştirilmez, yüz değişince çoklu seçim temizlenir, katman adları ve kopyaları arayüz dilinde, yeni katman numarası tekrar etmez; opaklık / malzeme / ayar katmanı değişikliği 3D'de anında görünür.
- Degrade düzenleyicide duraklar sürüklenir; kalem yolunu doldurma / kontur seçimi, maskeyi ve kilidi dikkate alır; Doldur ve Sil grup / ayar / metin katmanında boşa adım yazmaz; boş resim açmak değnek / kova "parça" modunu bozmaz; eksik şablon ve taşınmış proje anlaşılır mesaj verir; Roblox dışa aktarımı üzerine yazmadan sorar; 3D paneli ekran dışına kaçmaz, video kaydı sürerken düğmeler bekler; komut aramada Yinele bir kez görünür.

- Sağlamlık: geri alma / yineleme adımı hata verirse geçmiş kaymaz ve geçmiş panelinden atlarken arayüz bir kez yenilenir; bozuk kayıtlı fırça ya da desen sessizce kaybolmaz (konsola yazılır), kaydedilemezse uyarı çıkar; bilinmeyen ayarlama komutu ve hata veren filtre katmanı bozmaz, önizlemeyi temizler; negatif parlaklık / doygunluk filtresi geçersiz olmaz; sıfır boyutlu piksel okuma hata vermez; kendi üstüne katlanan perspektif köşeleri sonsuz nokta üretmez; degrade simgesi sayfada iki kez çizilince boş kalmaz; 3D ışık düğmesinin seçili çerçevesi görünür.

### Test

- Yeni: `sptest`, `fixtest`, `tooltest`, `robloxtest`, `weartest`, `uxtest`.
- `tools/check-i18n.mjs` (`npm run check-i18n`, CI'da): `source.json` koddaki metinlerle, dil dosyaları `source.json` ile birebir mi; eksik, eskimiş, boş, yer tutucusu farklı ya da yalnız büyük/küçük harfle ayrılan anahtar kalmasın. `i18n-extract.mjs --check` hiçbir şey yazmadan denetler.

## 0.4.2 (2026-12-11)

Kolaylıklar ve tek, kendini güncelleyen sürüm.

### Yeni

- **Komut arama (Ctrl+K, Yardım → Komut Ara…).** Menüdeki bütün komutlar arayüz dilinde aranır; ok tuşları seçer, Enter çalıştırır, Esc kapatır. Kısayollar ve menü yolu yanında görünür.
- **Son kullanılan renkler** Renk panelinin altında (en çok 14). Fırça, kova, degrade ve şekil adımlarının rengi eklenir; desenle boyama ve maske eklenmez. Tık seçer, sağ tık kaldırır.
- **Favori ve son kullanılan silahlar** açılış ekranının en üstünde. Kartın köşesindeki yıldız favoriye ekler ya da çıkarır.
- **Aynı Klasöre Yeniden Dışa Aktar (Ctrl+Alt+Shift+E).** Bu oturumda en son dışa aktarılan klasöre sormadan yeniden yazar; klasör yoksa normal dışa aktarma açılır.
- **Alt + sağ tuşla sürükleme:** sağa/sola fırça boyutu, yukarı/aşağı yuvarlak fırçanın sertliği (Photoshop'taki gibi). Halka sürüklemenin başladığı yerde kalır, durum çubuğu değeri gösterir.
- **Şablon paketleri.** Yardım → Şablon Paketi Ekle… bir klasördeki şablonları (ya da tek bir şablon klasörünü) `%APPDATA%\Iris Skin Studio\templates` altına kopyalar; kurulu olanlar atlanır. Paketler güncellemeden etkilenmez, açılış ekranında kendi bölümünde görünür ve projeler, 3D önizleme ve dışa aktarma onlarla da çalışır. Yardım → Şablon Paketleri Klasörünü Aç.

### Değişen

- **Full sürüm de kendini günceller.** İlk açılışta içindeki CB şablonlarını şablon paketlerine kopyalar; genel sürüme güncellense de şablonlar kalır.

### Düzeltmeler

- "Dışa aktarıldı → klasör" bildirimi, klasör yolunda `-` olduğunda Türkçe kalıyordu.

### Test

- `--selftest=packtest [--testlang=en|de|ru]`: şablon paketi kurma (iki kez ve tek klasör), açılış ekranı kartı, paket şablonunda skin, kaydet ve aç, 3D, son renkler, yeniden dışa aktarma, Alt + sağ sürükleme, komut arama, favoriler. Dört dilde 10/10.

## 0.4.1 (2026-12-11)

Bellek turu ve hata düzeltmeleri. Dışa aktarılan dokular 0.4.0 ile bit bit aynıdır (`npm run gold` ile üç ayarda doğrulandı: ekran kartıyla Normal ve Hafif, ekran kartısız Hafif).

### Bellek

- **Geri alma geçmişi adım başına tek kopya tutar** (önceden iki). Geçmişten düşen adımların belleği hemen bırakılır.
- Geçmiş bütçesi bilgisayarın RAM'ine göre ayarlanır (4 GB'lık bir bilgisayarda Hafif modda yaklaşık 120 MB, Normal modda yaklaşık 245 MB).
- Seçimler geçmişte kopyalanmadan saklanır.
- **Şablon verisi küçüldü:** parça haritası piksel başına 4 bayt yerine 1 bayt tutar, "dış alan" kopyası kaldırıldı, gölgelendirme görüntüsü yalnızca açıkken yüklenir.
- Katman başına maske önbelleği kaldırıldı.
- İşi biten geçici tuvaller hemen bırakılır. Uygulama boştayken fırça ve birleştirme tuvalleri bırakılır (Hafif modda 5 sn, Normal modda 30 sn sonra); ilk fırça darbesinde yeniden kurulur.
- **Dışa aktarma haritaları tek tek üretir:** tepe bellek düşer. Bedeli: zayıf donanımda dışa aktarma uzar (ağır bir belgede ekran kartı yokken yaklaşık 6,5 sn yerine 10 sn, dahili Intel'de 2,5 sn yerine 3,5 sn).
- Proje açarken ve kaydederken sıkıştırılmış kopyalar bellekte bekletilmez.
- Canlı ayna, aynalanan katmanları yeniden oluşturmak yerine yerinde günceller.
- Ana ekrana dönünce kapatılan belgenin belleği gerçekten bırakılır (katman paneli belgeyi bellekte tutuyordu).
- Ölçüm (ağır belge, ayrılmış bellek): Hafif modda ekran kartı yokken boşta 1120 → 836 MB, dışa aktarma tepesi 1462 → 946 MB, proje açma tepesi 1480 → 1113 MB; Normal modda RTX ile boşta 3523 → 2498 MB. Tam tablo README'de ("Bellek ölçümleri").

### Hız

- Zayıf donanımda boyama ve gezinme hızlandı. Aynı test, aynı makine, 0.4.0 → 0.4.1:
  - ekran kartı yok: boyama 54 → 82 fps (Normal), 45 → 65 fps (Hafif); gezinme 76 → 136 fps; geri alma 749 → 543 ms (Normal), 186 → 128 ms (Hafif);
  - dahili Intel UHD: boyama 85 → 103 fps (Normal), 116 → 136 fps (Hafif).
- RTX'te her şey zaten ekranın sınırındaydı (143 fps); değişmedi.

### Desenle boyama

- Fırçanın yeni **Kaynak** seçeneği: **Renk** (eskisi gibi), **Desen** (Desenler panelinde seçili desen, kendi renkleriyle), **Desen + renk** (desen, ön plan rengiyle boyanmış). Yanında **Desen ölçeği**.
- Fırça seçiliyken Desenler panelinde bir desene tıklamak deseni fırçaya verir; panelde **Fırçayla boya** düğmesi var.
- Seçim, parçaya kilitleme, simetri, opaklık ve karışım modu desenle de çalışır.

### Arayüz

- **Paneller boyutlandırılabilir:** sağ panel sütununun sol kenarı sürüklenerek genişletilir; Fırçalar / Desenler paneli alt kenarından uzatılır. Boyutlar hatırlanır, kenara çift tıklamak varsayılana döndürür. Paneller pencereye sığmazsa sütun kayar, böylece uzatma küçük ekranda da işe yarar.
- **Paneller serbest:** Renk, Fırçalar / Desenler ve Katmanlar panelleri başlığından sürüklenerek yerinden ayrılır ve yüzen pencere olur.
  - Yüzen panel başlığından taşınır, sağ alt köşesinden boyutlandırılır.
  - Sağ sütuna geri bırakılınca bırakıldığı yere yerleşir; panellerin sırası böyle değiştirilir.
  - Başlıktaki ▾ paneli daraltır, ⧉ ayırır ya da yerleştirir.
  - Başlığa sağ tıklayınca **Panel düzenini sıfırla** var.
  - Bütün paneller ayrılınca sütun kalkar, tuval tam genişliğe yayılır. Düzen hatırlanır.
- **Pencereler boyutlandırılabilir:** her pencere sağ alt köşesinden büyütülüp küçültülebilir.
- **Fırça ve desen gizleme:** her fırçanın ve desenin (hazır olanlar dahil) sol üst köşesinde gizle düğmesi var. Gizlenenler panelden kalkar, silinmez; **Gizlenenleri göster** düğmesiyle geri gelir. Seçim hatırlanır.

### Çeviri

- İngilizce (ve Rusça, Almanca) arayüzde Türkçe kalan yerler düzeltildi:
  - otomatik katman adları ("Ağız 1", "Katman 1 parça (kesilen)", "kopya", "(aynalı)");
  - malzeme ve parçalara ayırma pencerelerinin başlıkları;
  - katman stilindeki "(kapalı — soldan işaretle)";
  - araç ve renk örneği ipuçları ("sağ tık: diğer araçlar");
  - menüdeki ikinci "Yinele";
  - kaydetme penceresindeki dosya türü (artık "Iris project").
- `--selftest=i18ntest`: arayüzü İngilizceye çevirip bütün menü komutlarını, araçları, panelleri ve pencereleri açar, Türkçe kalan metni listeler. `--testlang=de` ya da `ru` ile öbür dillerde de çalışır. Bu sürümde üç dilde de sonuç: 0.
- `--selftest=usertest --testlang=de`: kullanıcı turu. Ana ekrandan başlayıp 51 adımda gerçek işleri yapar (şablon açma, kova, desenli fırça, seçim, metin, katman stili, malzeme, filtreler, dönüştürme, ayna, 3D, panel boyutlandırma, gizleme, dışa aktarma, kaydedip yeniden açma, yardım) ve her adımda ekran görüntüsü alır.
- Kullanıcı turunda bulunup düzeltilenler:
  - Yeni boş resim penceresinde ad kutusu "Adsız" diyordu; artık seçili dilde ("Unbenannt", "Untitled").
  - Sağ tık menüsü uzun (Almanca) metinlerle ekranın altından taşıyordu.
  - 3D önizlemenin başlık çubuğu Almancada sıkışıyordu.
  - Fırçalar panelinin alt düğmeleri uzun metinlerle kesiliyordu; panel varsayılan olarak biraz daha yüksek.
  - Roblox dışa aktarımının kurulum rehberi yalnızca Türkçeydi; artık Türkçe dışındaki dillerde İngilizce (`ROBLOX_SETUP.txt`).

### Düzeltmeler

- Görev çubuğunda ve Görev Yöneticisi'nde uygulamanın adı yalnızca **Iris** olarak görünür (uzun açıklama kaldırıldı).
- Dosya adları İngilizce: `Iris-<sürüm>-Portable.exe` (önceden `-Tasinabilir`), özel sürümde `-Full` (önceden `-Tam`). Explorer'da `.kskin` dosyalarının türü "Iris skin project".
- **Kopyala / Kes / Yapıştır çalışıyor.** Electron 45 pano arabirimini değiştirdiği için kopyalama sistem panosuna hiç ulaşmıyor, yapıştırma da hata veriyordu. Artık çalışıyor: başka programdan kopyalanan görsel yapıştırılır, uygulama içinde kopyalanan parça aynı yere yapıştırılır. Pano yazılamazsa uygulama içi kopyala / yapıştır yine çalışır.
- **Çökme yedeği:** "Yedeği sil" sorusuna hayır dendiğinde yedek artık ayrı bir proje dosyası olarak saklanır (Son projeler listesinde). Önceden bir sonraki kapanışta siliniyor ya da üzerine yazılıyordu.
- Kurtarma başka bir nedenle başarısız olursa yedek korunur.
- Yarım kalan dönüştürme varken pencere kapatılırsa ya da başka bir proje açılırsa uygulama sorar.
- Dışa aktarma, klasörde başka bir dışa aktarım varsa üzerine yazmadan önce sorar. Aynı belgeyi aynı klasöre yeniden aktarırken sormaz.
- Dışa aktarma sürerken düzenleme kilitlenir; bir dosya yazılamazsa geçici bellek yine bırakılır.
- Grup taşınınca içindeki metin katmanının konumu da taşınır (geri al ve yinele ile birlikte).
- 3D'de dikişin öbür yüzüne boyarken canlı ayna önce eşitlenir.
- Resim Boyutu ve Tuval Boyutu geri alınınca seçim geri gelir.
- Kısayol listesi: R tuşu Görünümü Döndür'dür (Parmak değil).
- Başka dillerde Türkçe kalan birkaç metin çevrildi (şablon kurulu değil iletisi, ayarlama katmanı penceresi, opaklık ve sertlik bildirimleri, menüdeki ayarlama katmanları).

### Testler ve araçlar

- `npm run mem`: sabit bir belgeyle sekiz noktada bellek ölçümü; `--app=KLASÖR` eski bir sürümü aynı testle ölçer.
- Self test: 27 işlemlik geri alma gidiş-dönüş testi (her adımda piksel ve seçim karşılaştırması), bellek defteri denetimleri, yeni düzeltmelerin denetimleri.
- `npm run fuzz`: rastgele işlem testi (tohumlu; rastgele işlemler ve geri al / yinele; her adımda belge özeti ve "bırakılmış tuval yok" denetimi). Fırça ve simetri, klonlama, kes / kopyala, filtreler, ayarlama katmanları, stiller, gruplar, metin, kaydet / aç dahil.
- `electron . --selftest=cliptest`: pano denemesi (sistem panosuna yazar; bu yüzden self testin parçası değildir).
- Yalnızca testlerde: çöp toplamayı zorlama ve ekran kartı sürecinin belleğini okuma.

## 0.4.0 (2026-12-11)

Zayıf bilgisayar sürümü: Hafif mod, hız ve bellek iyileştirmeleri, sağlamlaştırma.

### Hafif mod (zayıf bilgisayarlar için)

- **Görünüm → Performans** menüsü: Otomatik (bilgisayara göre), Normal (tam çözünürlük), Hafif (yarım çözünürlük).
- Aynı menüde **Performans Bilgisi** penceresi: şu anki modu gösterir, mod buradan da değişir.
- Hafif modda silah belgeleri şablonun yarım çözünürlüğünde çalışır. Bellek ve işlem yükü azalır.
- Dışa aktarılan dokular yine tam boyutta yazılır: yarım boyutlu belge katman katman büyütülür.
- Hafif modda geri alma geçmişi daha az adım ve bellek tutar.
- 3D önizleme daha küçük dokular ve daha düşük piksel oranı kullanır.
- Tuval görünümü daha az ara kopya saklar (küçültülmüş kopyalar ve katman stili önbelleği).
- Hafif modda yeni boş resim en fazla 4096 px olur (Normal modda 8192 px).
- **Otomatik algılama.** Az RAM, dahili ya da yazılım GPU, küçük doku sınırı varsa Hafif mod kendiliğinden açılır.
- Uygulama Hafif modu kendisi seçtiğinde bunu bir kez, nedeniyle birlikte söyler.
- Durum çubuğunda "Hafif mod" / "Normal mod" etiketi var. Tıklayınca mod değiştirilir.
- Mod değişince açık belgeyi yeni çözünürlüğe çevirmeyi sorar. Çevirirsen geri alma geçmişi temizlenir.
- Tam çözünürlükte kaydedilmiş proje Hafif modda yarım çözünürlükte açılır. Dosyadaki ayrıntı sessizce ezilmez: Farklı Kaydet önerilir.
- Hafif modda kaydedilmiş proje Normal modda tam boyuta büyütülerek açılır.
- Çözünürlük değişince metinler, kılavuzlar ve katman stili ölçüleri de ölçeklenir.
- GPU'su olmayan bilgisayarda 3D önizleme yazılım WebGL ile yine açılır.
- Zayıf bilgisayarı denemek için başlatma bayrakları: `--lowend`, `--nogpu`, `--igpu`, `--perf=normal|hafif`.

### Ölçümler

Tek bir dizüstünde, üç ayrı biçimde çalıştırılarak ölçüldü (5 katmanlı AK-47 skini, her ayar üç kez, ortanca). Tam tablo README'de.

- Bellek: Normal 1830 MB → Hafif 1118 MB (RTX 4050); ekran kartı yokken 1441 MB → 696 MB.
- Dahili Intel UHD'de boyama: Normal 85 fps → Hafif 116 fps.
- Ekran kartı yokken geri alma 749 ms → 186 ms, 3D güncelleme 215 ms → 49 ms.
- `npm run perf` aynı ölçümü altı ayarda yeniden yapar.

### Hız

- Stilli katmanlar (gölge, kontur, desen kaplaması) her karede yeniden hesaplanmaz; önbellekten çizilir. Ekran kartı olmayan bilgisayarda kare süresi 143 ms'den 4 ms'ye indi.
- Uzaklaştırılmış görünümde tuval küçültülmüş kopyalardan çizilir.
- Cetvel ve ızgara açıkken imleç hareketi hızlandı.
- Malzeme haritaları dışa aktarılırken kaplama bir kez hesaplanır (önceden üç kez).

### Sağlamlaştırma

- Proje dosyası önce geçici dosyaya yazılır, sonra yerine konur: yazma yarıda kesilirse eski dosya bozulmaz.
- Uygulama açıkken `.kskin` dosyasına çift tıklanınca dosya açık olan pencerede açılır.
- Çizim penceresi çökerse uygulama bunu söyler ve yeniden yüklemeyi önerir.
- 3D önizleme açılamazsa (WebGL yoksa ya da bağlam kaybolursa) uygulama 2D olarak çalışmaya devam eder.
- Kurulu olmayan bir şablonla kaydedilmiş proje açılırken anlaşılır bir ileti gösterilir.
- Döner tabla videosu dahili ekran kartında boş çıkmaz: kayıt, kodlayıcının ilk verisini bekler; gerekirse öbür biçime geçer.
- Kaydedilen fırça uçları yeniden kaydedildikçe bozulmaz.
- Desen yüzdesi her iki modda aynı görünür (yüzde, tam boyutlu dokuya göredir).

### Derleme ve denetim

- `npm run dist` yayınlanabilir sürümü derler. **CB Models 2026 şablonları artık kurulum dosyasında yok**: o modeller başka bir oyuna ait.
- `npm run dist:full` yalnızca kendi bilgisayarında kullanmak için CB şablonlu özel sürümü derler (`-Full` adlı dosyalar, kendini güncellemez).
- `tools/check-assets.mjs`: her şablonun dosyalarını, ölçülerini ve 3D modelini denetler. Derlemeden önce kendiliğinden çalışır.
- `.github/workflows/ci.yml`: her gönderimde kaynak denetimi, şablon denetimi ve sözdizimi denetimi (uygulamayı başlatmaz).
- `npm run gold` (`tools/gold-run.mjs` + `goldtest.js`): sabit bir belgenin bütün çıktılarının özetini alır; iki sürümün aynı pikselleri ürettiğini kanıtlamak için.
- Self test, CB şablonları kurulu değilse o denetimi atlar (GitHub'dan indirilen kaynakta da geçer).
- Kurulum dosyası küçüldü: yalnızca dört dilin Chromium dil dosyaları paketlenir.
- Self test kendi profilini kullanır; kullanıcının ayarlarına ve otomatik yedeğine dokunmaz.

### Bağlı ayna

- Bağlantı Hafif / Normal arasında çevrilen projelerde ve kurtarılan yedeklerde korunur.

### Ctrl + sürükle ile düz çizgi

- Esc yarım kalan düz çizgiyi iptal eder.
- Araç değişince ya da fare bırakılmadan kaybolunca yarım kalan çizgi bir sonraki çizimi bozmaz.
- Klonlama damgasında önce Alt + tık ile kaynak noktası seçmen istenir.
- Shift + tık ile devam eden çizgi yalnızca aynı belgede ve aynı yüzde son noktadan başlar.

### Seçimin içine fotoğraf yerleştirme

- 0.3.1'de geldi (aşağıda). Kodda bu sürümden sonra değişiklik yok.

### Düzeltmeler

- Çokgen kementte ilk tık artık yalnızca ilk köşedir; iki tıkla üçgen kapanmaz.
- Sihirli değnek belgenin dışında tıklanınca bir şey yapmaz.
- Katman maskesi düzenlenirken şekil aracı maskeye çizer, katmanın piksellerine değil.
- Kırpma tabanı gizli katmana kırpılan katmanlar da çizilmez.
- Otomatik yedek alınırken yapılan fırça darbesi kaydedilmiş sayılmaz.
- Geri alma sınırı küçülünce yineleme adımları bozulmaz.
- Kullanıcının kendi fırça ve desen adları çevrilmez.
- `tools/check-src.mjs`: testten önce kaynak denetimi. Her betik ayrıştırılır; satır ortasında kodu gizleyen yorumlar yakalanır.

## 0.3.1 (2026-12-10)

- **Bağlı ayna.** Aynalanan yüz canlı ayna olarak kalır.
  - Kaynak yüzde yaptığın her şey 3D'ye, dışa aktarıma ve kayda kendiliğinden gelir.
  - Aynalanan yüzü kendin düzenlersen bağlantı kopar.
  - Bağlantı projeyle birlikte kaydedilir.
- **Düz çizgi.** Fırça, silgi ve benzer araçlarda Ctrl + sürükle düz çizgi çeker (Shift ile 45° adım).
  Shift + tık son noktadan düz çizgiye devam eder.
- **Seçimin içine yerleştirme.** Seçim varken eklenen fotoğraf seçimi kaplar ve seçimden bir katman maskesi alır (Photoshop'taki "İçine Yapıştır").
- **Sihirli değnek.** Varsayılan olarak tüm katmanlara bakar.
  Aktif katman tıklanan yerde boşsa kendiliğinden tüm katmanlara bakar. Önceden boş katmanda bütün belgeyi seçiyordu.
- **3D renkleri.** 3D önizleme "Neutral" ton eşlemesine geçti. Doygun renkler artık soluk görünmez.
- **Katman opaklık kaydırıcısı** her panel genişliğinde görünür.
- **CB Models 2026.** 33 silah ve 7 bıçak ayrı bir bölümde.
  - Roblox görünüm modellerinden `tools/roblox-viewmodels.mjs` ile üretilir; bıçaklar otomatik hizalanır.
  - Bu modeller başka bir oyuna ait. Repoya konmaz (`.gitignore`).
- **Dil.** İlk açılışta arayüz İngilizce.
  Metin ayıklayıcı artık JavaScript'i ayrıştırarak çalışıyor (acorn). Kaçan 27 metin çevrildi.
- **Döner tabla videosu.** Video boş çıkarsa WebM ile kendiliğinden yeniden dener.
- **Kurulum dosyası adları tireli:** `Iris-Setup-<sürüm>.exe`, `Iris-<sürüm>-Portable.exe`. GitHub sürüm yüklemesi ve güncelleyici için.
- **Yeni logo.**
- **Odaklı test.** `electron . --selftest=<ad>` yalnızca `app/renderer/js/<ad>.js` dosyasındaki testi çalıştırır.

## 0.3.0 (2026-12-10)

- **Uygulamanın adı Iris.** Pencere başlığı, logo, açılış ekranı.
  - Kurulum sihirbazında logolu yan görsel ve üst bant (`build/`).
  - Ayarlar `%APPDATA%\Iris Skin Studio` klasörüne taşındı. Eski `Kontra Skin Studio` klasörü ilk açılışta kopyalanır.
  - `.kskin` proje biçimi aynı kaldı.
- **22 CS2 bıçağının şablonu.** Sol ve sağ yüz, parça haritası, 3D model.
  - Açılış ekranında ayrı grup, bıçak parça adları (Ağız, Sap, Siper, Vida / pim).
  - Tek parçalı bıçaklarda sap kesme noktası. Roblox boyu 1,3 stud.
  - `index.json` artık birleştirilerek yazılır: silahlar ve bıçaklar ayrı üretilebilir.
- **Katman grupları.** İç içe gruplar, açılır / kapanır klasör, sürükleyip gruba sokma.
  Ctrl + tık çoklu seçim, Ctrl+G / Ctrl+Shift+G.
- **Katman maskeleri.** Siyah gizler, beyaz gösterir. `\` maskeyi düzenler.
  Seçimden maske, ters çevir, aç / kapa, uygula, sil.
- **Ayarlama katmanları.** Altındaki her şeyi bozmadan değiştirir. Ayarları sonradan da değişir.
  Ton / doygunluk, düzeyler, parlaklık / kontrast, renk dengesi, renk tonu, siyah beyaz, negatif, posterleştir, eşik.
- **Dönüştürme.** Serbest dönüştürmeye perspektif ve çarpıtma (4×4 ızgara, hazır biçimler) eklendi.
- **Kalem aracı (P).** Bezier yollar. Kontur, doldur, seçime çevir, şekil katmanı, yol üzerinde metin.
- **Degrade düzenleyici.** Renk ve opaklık durakları, hazır ve kendi degradelerin.
- **Görünüm.**
  - Tuval döndürme (R; Shift ile 15° adım).
  - Cetveller (Ctrl+R), cetvelden sürüklenen kılavuzlar, ızgara (Ctrl+').
  - Kılavuza, ızgaraya, kenara ve merkeze yapışma.
  - Parmak aracı R kısayolunu döndürmeye bıraktı.
- **Canlı simetri.** Fırça aynı yüzde, diğer yüzde ya da ikisinde birden aynalanarak çizer. Tek geri al adımı.
- **3D modelin üstüne boyama.** 3D önizlemede "Boya" açılınca fırça doğrudan modelin üstünde çalışır.
- **Render ve döner tabla videosu.** Saydam arka planlı PNG render. MP4 ya da WebM döner tabla videosu.
- **Roblox için dışa aktarma (Ctrl+Shift+R).**
  - İki yüz tek atlasta (1024 ya da 512 px).
  - SurfaceAppearance haritaları: ColorMap, MetalnessMap, RoughnessMap, NormalMap.
  - OBJ'nin UV'leri atlasa göre. Roblox'un 20.000 üçgen sınırı için mesh parçalara bölünür.
  - Boy stud cinsinden. Klasöre Türkçe `ROBLOX_KURULUM.txt` yazılır.
- **Otomatik kaydetme ve kurtarma.** 3 dakikada bir arka planda yedek.
  Uygulama düzgün kapanmazsa sonraki açılışta kurtarma önerilir. Kaydetme de hızlandı.
- **Otomatik güncelleme.** Yeni sürüm GitHub Releases'tan iner; "Yeniden başlat ve güncelle" der.
  Yardım → Güncellemeleri Denetle ile elle de denetlenir.
- **Diller.** Türkçe, English, Русский, Deutsch. Menüler ve dosya pencereleri de çevrilir. Seçim hatırlanır.
- **Kısayol özelleştirme.** Yardım → Kısayolları Özelleştir.

## 0.2.0 (2026-12-10)

- **Tema.** Orta gri (Photoshop klasik, varsayılan), koyu ya da açık. Silah dışı griyle soluklaşır.
- **Katman stili.** Photoshop'taki gibi efekt listesi.
  - Eğim ve kabartma, kontur (dışarıda / içeride / ortada).
  - İç gölge, iç parıltı.
  - Renk, degrade ve desen kaplama.
  - Dış parıltı, gölge.
  - Hazır stiller: altın, krom, neon, gravür, çıkartma.
- **Fırça efektleri.** Karışım modu, renk dinamiği, doku.
- **Yeni filtreler.** Hareket bulanıklığı, dalga, glitch, kenar bul, posterleştir, eşik.
  Skin için kenar aşınması ve kir / eskitme.
- **Silah parçalarına ayırma (Ctrl+Shift+K).** Bir katmanı dipçik, gövde, namlu, şarjör, kabza… katmanlarına böler.
  Gövdeyle tek parça olan dipçik ayarlanabilir kesme noktasıyla ayrılır.
- **Seçimi Yeni Katmana Kes (Ctrl+Shift+J).**
- **Normal resim.** Yeni Boş Resim (istenen ölçü, en fazla 8192 px), resim açma.
  Görüntü Boyutu, Tuval Boyutu. PNG, JPG ya da WebP kaydetme.

## 0.1.0 (2026-12-10)

İlk sürüm. Adı o zaman Kontra Skin Studio'ydu.

- **35 CS2 silahının şablonu.** Sol ve sağ yüz; parça haritası, şablon çizgileri, gölge.
- **Katmanlar.** Karışım modları, kırpma maskesi, katman stili ve malzeme.
- **Fırça motoru.** PNG ve Photoshop `.abr` fırçaları, seçimden fırça.
- **Desenler, seçim araçları ve parça seçimi, serbest dönüştürme.**
- **Ayarlamalar ve filtreler.**
- **Canlı 3D önizleme.**
- **Blender'a hazır doku dışa aktarımı.**
- **`.kskin` proje dosyası.**
- **Kendi kendini test eden mod ve Windows kurulum paketi.**
- **Hız.**
  - Katman bileşimi önbellekte. Fırça imleci ve seçim çizgisi ayrı üst tuvalde.
  - Geçmiş GPU'dan geri okumadan çalışır.
  - Aynı testte boyama 4 fps'ten 142 fps'e çıktı (monitör sınırı).
  - 3D yalnızca değişen yüz için ve boyama durunca güncellenir.
- **Boş yüzü aynalama sorusu.** Diğer yüze geçerken, 3D açarken ve dışa aktarırken boş yüzü aynalamayı sorar.
