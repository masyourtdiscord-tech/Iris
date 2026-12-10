// The guide (Help > Guide), one HTML text per interface language.
export const HELP = {
  tr: `
  <h4>1. Silahı seç</h4><p>Açılış ekranından bir silaha tıkla. Her silahın <b>Sol yüz</b> ve <b>Sağ yüz</b> sayfası var (üstteki sekmeler, <kbd>Tab</kbd> ile geç). Gri çizgiler silahın parçalarını gösterir; silahın dışı karartılır.</p>
  <h4>2. Çiz</h4><p>Photoshop gibi: soldaki araçlar, üstte aracın ayarları, sağda Renk / Fırçalar / Katmanlar / Geçmiş. Her şeyi <b>katmanlarda</b> yap: <kbd>Ctrl+Shift+N</kbd> yeni katman.</p>
  <ul><li><b>Parça seç (W)</b>: silahın bir parçasına tıkla, sadece o parça seçilir (Shift: ekle, Alt: çıkar). Sonra boya, doldur ya da fotoğraf yerleştir.</li>
  <li><b>Parçaya kilitle</b>: fırçanın üst çubuğundaki kutu. Açıkken boya, başladığın parçanın dışına taşmaz.</li>
  <li><b>Boya kovası (G)</b>: “Tüm parça” ile tek tıkla bir parçayı renk ya da desenle (karbon, kamuflaj…) doldur.</li>
  <li><b>Kırpma maskesi (Ctrl+Alt+G)</b>: üstteki katman sadece alttaki katmanın boyalı yerlerinde görünür. Desen ya da fotoğrafı bir şeklin içine koymanın en kolay yolu.</li></ul>
  <h4>3. Fotoğraf ve fırça ekle</h4><p>Fotoğrafı pencereye <b>sürükleyip bırak</b>, <kbd>Ctrl+V</kbd> ile yapıştır ya da Dosya → Fotoğraf Yerleştir. Yeni katman olur ve serbest dönüştürme açılır: köşelerden büyüt, dışarıdan döndür, <kbd>Enter</kbd> ile uygula.</p>
  <p>Kendi fırçan: Fırçalar panelinde “+ Fırça” (PNG, JPG ya da Photoshop <b>.abr</b>). Ya da bir şekil seçip “Seçimden fırça”. Desenler için aynısı Desenler sekmesinde.</p>
  <h4>4. Malzeme</h4><p>Her katmanın bir <b>malzemesi</b> var (Katmanlar panelinde sarı etiket): boya, parlak lake, metal, altın kakma, krom, kauçuk, gravür, neon… 3D önizleme ve dışa aktarılan haritalar bunu kullanır.</p>
  <h4>5. 3D önizleme ve dışa aktarma</h4><p><kbd>F3</kbd> ile skini silahın üstünde canlı gör (FPS düğmesi: oyuncu gözü; “Modele boya” ile doğrudan modelin üstüne çiz). İşin bitince <b>Dosya → Dışa Aktar</b>: skin_SOL/SAG, mtl, yukseklik, isima PNG'leri ve Blender betiği bir klasöre yazılır. Roblox için <b>Dosya → Roblox İçin Dışa Aktar</b>. Projeyi <kbd>Ctrl+S</kbd> ile <b>.kskin</b> olarak kaydet; katmanlar korunur. Uygulama birkaç dakikada bir yedek alır, beklenmedik kapanmadan sonra açılışta kurtarmayı önerir.</p>`,
  en: `
  <h4>1. Pick a gun</h4><p>Click a gun on the start screen. Every gun has a <b>Left side</b> and a <b>Right side</b> page (tabs at the top, switch with <kbd>Tab</kbd>). Grey lines show the gun's parts; everything outside the gun is dimmed.</p>
  <h4>2. Paint</h4><p>Just like Photoshop: tools on the left, the tool's options at the top, Color / Brushes / Layers / History on the right. Do everything on <b>layers</b>: <kbd>Ctrl+Shift+N</kbd> makes a new layer.</p>
  <ul><li><b>Select part (W)</b>: click a part of the gun and only that part is selected (Shift: add, Alt: subtract). Then paint, fill or place a photo.</li>
  <li><b>Lock to part</b>: the box in the brush's options bar. While it is on, paint never leaves the part you started on.</li>
  <li><b>Paint Bucket (G)</b>: with “Whole part”, one click fills a part with a color or a pattern (carbon, camo…).</li>
  <li><b>Clipping Mask (Ctrl+Alt+G)</b>: the upper layer only shows where the layer below has paint. The easiest way to put a pattern or a photo inside a shape.</li></ul>
  <h4>3. Add photos and brushes</h4><p><b>Drag and drop</b> a photo onto the window, paste it with <kbd>Ctrl+V</kbd> or use File → Place Photo. It becomes a new layer with Free Transform on: scale from the corners, rotate from outside, apply with <kbd>Enter</kbd>.</p>
  <p>Your own brush: “+ Brush” in the Brushes panel (PNG, JPG or Photoshop <b>.abr</b>), or select a shape and use “Brush from selection”. Patterns work the same way in the Patterns tab.</p>
  <h4>4. Material</h4><p>Every layer has a <b>material</b> (the yellow tag in the Layers panel): paint, gloss lacquer, metal, gold inlay, chrome, rubber, engraving, neon… The 3D preview and the exported maps use it.</p>
  <h4>5. 3D preview and export</h4><p>Press <kbd>F3</kbd> to see the skin live on the gun (FPS button: player's view; “Paint on model” draws straight onto the model). When you are done, <b>File → Export</b> writes the skin_SOL/SAG, mtl, height and emission PNGs and a Blender script into a folder. For Roblox use <b>File → Export for Roblox</b>. Save the project as <b>.kskin</b> with <kbd>Ctrl+S</kbd>; layers are kept. The app makes a backup every few minutes and offers to recover it after an unexpected shutdown.</p>`,
  de: `
  <h4>1. Waffe wählen</h4><p>Klicke auf dem Startbildschirm auf eine Waffe. Jede Waffe hat eine Seite <b>Links</b> und eine Seite <b>Rechts</b> (Reiter oben, Wechsel mit <kbd>Tab</kbd>). Graue Linien zeigen die Teile der Waffe; alles außerhalb wird abgedunkelt.</p>
  <h4>2. Malen</h4><p>Wie in Photoshop: Werkzeuge links, Werkzeugoptionen oben, Farbe / Pinsel / Ebenen / Protokoll rechts. Arbeite immer auf <b>Ebenen</b>: <kbd>Ctrl+Shift+N</kbd> erstellt eine neue Ebene.</p>
  <ul><li><b>Teil auswählen (W)</b>: Klicke auf ein Teil der Waffe, nur dieses Teil wird ausgewählt (Shift: hinzufügen, Alt: abziehen). Dann malen, füllen oder ein Foto platzieren.</li>
  <li><b>Auf Teil fixieren</b>: das Kästchen in der Optionsleiste des Pinsels. Ist es an, malst du nie über das Teil hinaus, auf dem du begonnen hast.</li>
  <li><b>Farbeimer (G)</b>: Mit „Ganzes Teil“ füllt ein Klick ein Teil mit Farbe oder Muster (Carbon, Tarnmuster…).</li>
  <li><b>Schnittmaske (Ctrl+Alt+G)</b>: Die obere Ebene ist nur dort sichtbar, wo die Ebene darunter Farbe hat. Der einfachste Weg, ein Muster oder Foto in eine Form zu setzen.</li></ul>
  <h4>3. Fotos und Pinsel hinzufügen</h4><p><b>Ziehe ein Foto</b> ins Fenster, füge es mit <kbd>Ctrl+V</kbd> ein oder nutze Datei → Foto platzieren. Es wird eine neue Ebene mit „Frei transformieren“: an den Ecken skalieren, außerhalb drehen, mit <kbd>Enter</kbd> anwenden.</p>
  <p>Eigener Pinsel: „+ Pinsel“ im Pinsel-Bedienfeld (PNG, JPG oder Photoshop-<b>.abr</b>), oder eine Form auswählen und „Pinsel aus Auswahl“. Muster gehen genauso im Reiter Muster.</p>
  <h4>4. Material</h4><p>Jede Ebene hat ein <b>Material</b> (gelbes Etikett im Ebenen-Bedienfeld): Farbe, Hochglanzlack, Metall, Goldeinlage, Chrom, Gummi, Gravur, Neon… Die 3D-Vorschau und die exportierten Maps nutzen es.</p>
  <h4>5. 3D-Vorschau und Export</h4><p>Mit <kbd>F3</kbd> siehst du den Skin live auf der Waffe (FPS-Taste: Spieleransicht; „Auf Modell malen“ malt direkt auf das Modell). Zum Schluss schreibt <b>Datei → Exportieren</b> die PNGs skin_SOL/SAG, mtl, Höhe und Leuchten sowie ein Blender-Skript in einen Ordner. Für Roblox: <b>Datei → Für Roblox exportieren</b>. Speichere das Projekt mit <kbd>Ctrl+S</kbd> als <b>.kskin</b>; die Ebenen bleiben erhalten. Die App legt alle paar Minuten eine Sicherung an und bietet nach einem Absturz die Wiederherstellung an.</p>`,
  ru: `
  <h4>1. Выберите оружие</h4><p>Нажмите на оружие на стартовом экране. У каждого оружия есть страницы <b>Левая сторона</b> и <b>Правая сторона</b> (вкладки сверху, переключение клавишей <kbd>Tab</kbd>). Серые линии показывают детали оружия; всё вне оружия затемнено.</p>
  <h4>2. Рисуйте</h4><p>Как в Photoshop: инструменты слева, параметры инструмента сверху, справа Цвет / Кисти / Слои / История. Работайте на <b>слоях</b>: <kbd>Ctrl+Shift+N</kbd> создаёт новый слой.</p>
  <ul><li><b>Выбор детали (W)</b>: нажмите на деталь оружия, и будет выделена только она (Shift: добавить, Alt: вычесть). Затем рисуйте, заливайте или вставьте фото.</li>
  <li><b>Только по детали</b>: флажок на панели параметров кисти. Пока он включён, краска не выходит за деталь, с которой вы начали.</li>
  <li><b>Заливка (G)</b>: в режиме «Вся деталь» один щелчок заливает деталь цветом или узором (карбон, камуфляж…).</li>
  <li><b>Обтравочная маска (Ctrl+Alt+G)</b>: верхний слой виден только там, где на нижнем слое есть краска. Самый простой способ поместить узор или фото внутрь формы.</li></ul>
  <h4>3. Фото и кисти</h4><p><b>Перетащите фото</b> в окно, вставьте его через <kbd>Ctrl+V</kbd> или выберите Файл → Поместить фото. Оно станет новым слоем со свободным трансформированием: масштаб за углы, поворот снаружи, применить — <kbd>Enter</kbd>.</p>
  <p>Своя кисть: «+ Кисть» на панели Кисти (PNG, JPG или <b>.abr</b> из Photoshop) либо выделите форму и выберите «Кисть из выделения». Узоры добавляются так же на вкладке Узоры.</p>
  <h4>4. Материал</h4><p>У каждого слоя есть <b>материал</b> (жёлтая метка на панели Слои): краска, глянцевый лак, металл, золотая инкрустация, хром, резина, гравировка, неон… Его используют 3D-просмотр и экспортируемые карты.</p>
  <h4>5. 3D-просмотр и экспорт</h4><p>Клавиша <kbd>F3</kbd> показывает скин на оружии в реальном времени (кнопка FPS: вид игрока; «Рисовать на модели» — рисование прямо на модели). В конце <b>Файл → Экспорт</b> записывает в папку PNG skin_SOL/SAG, mtl, высоты и свечения и скрипт для Blender. Для Roblox — <b>Файл → Экспорт для Roblox</b>. Сохраняйте проект в <b>.kskin</b> через <kbd>Ctrl+S</kbd>; слои сохраняются. Приложение каждые несколько минут делает резервную копию и после сбоя предлагает её восстановить.</p>`,
};
