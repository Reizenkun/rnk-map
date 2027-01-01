# RNK Map

Векторная карта мира GTA V для FiveM. Она остаётся чёткой при любом масштабе, строит маршруты по дорогам и работает в телефонах, планшетах, диспетчерских панелях и на любой другой странице NUI.

[English version](README.md)

| Тёмная                                  | Светлая                                   |
| --------------------------------------- | ----------------------------------------- |
| ![Город в тёмной теме](images/dark.jpg) | ![Город в светлой теме](images/light.jpg) |

- **Готовый ресурс.** Игрок открывает карту клавишей, видит, где находится, щелчком ставит метку и получает маршрут до неё. То же самое можно сделать по индексу через поле поиска.
- **Библиотека для своего интерфейса.** Карта встраивается в элемент вашей страницы одним вызовом. Это обычный модуль JavaScript, фреймворк не нужен.
- **Слой для Leaflet.** Если в вашем телефоне или панели уже есть карта на Leaflet, замените слой с тайлами, а остальной код оставьте как есть.
- **Маршруты по дорогам** с учётом одностороннего движения, подсказкой о следующем повороте и перестроением, если игрок съехал с пути.
- **Почтовые индексы** под курсором или прямо на домах, поиск по индексу и функции, которые находят ближайший индекс и место по индексу.
- **Блипы вашего сервера** со значками из игры, по группам, которые игрок может скрыть. Одна строка в ресурсе передаёт карте их названия, а экспорты добавляют свои маркеры и цветные зоны.
- **Светлая и тёмная темы**, каждый цвет задаётся переменной CSS. Названия на английском и русском, ещё один язык добавляется одним файлом.
- Архив весит 2,3 МБ. Пока карта стоит на месте, она ничего не рисует.

![Карта ресурса с маршрутом](images/route.jpg)

## Установка

1. Скачайте `rnk-map.zip` из [последнего релиза](https://github.com/Reizenkun/rnk-map/releases/latest) и распакуйте в `resources`. Папка должна называться `rnk-map`.
2. Добавьте в `server.cfg` строку выше строк с ресурсами, которые используют карту:

   ```cfg
   ensure rnk-map
   ```

3. Перезапустите сервер. В игре нажмите **F7** или введите `/map`. Escape закрывает карту.

Берите архив из релиза, а не исходный код с этой страницы: в исходном коде нет файлов карты.

## Настройки

Они лежат в `config.lua`.

| Настройка           | По умолчанию |                                                                                                                                                            |
| ------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Standalone`        | `true`       | `false`: без команды и клавиши. Подходит, если карта нужна только другим ресурсам.                                                                         |
| `Command`           | `'map'`      | Команда в чате.                                                                                                                                            |
| `Key`               | `'F7'`       | Клавиша. Игрок может сменить её в настройках игры. `false`: без клавиши.                                                                                   |
| `Language`          | `'en'`       | `'en'`, `'ru'` или [свой язык](docs/language.md).                                                                                                          |
| `Theme`             | `'dark'`     | `'dark'` или `'light'`.                                                                                                                                    |
| `Zoom`              | `4.5`        | Масштаб при открытии.                                                                                                                                      |
| `Postals`           | `'hover'`    | `'hover'`: индекс и улица под курсором. `'always'`: индексы видны на самой карте, если она достаточно приближена. `'off'`: без индексов и без поля поиска. |
| `ClickSetsWaypoint` | `true`       | Щелчок ставит метку игры.                                                                                                                                  |
| `Blips`             | `true`       | Карта показывает [блипы игры](#блипы-и-маркеры). `false`: без блипов.                                                                                      |
| `BlipCategories`    | `{}`         | [Свои группы](#группы) для блипов.                                                                                                                         |
| `Interval`          | `100`        | Как часто обновлять позицию игрока, в миллисекундах. Действует только при открытой карте.                                                                  |

## Блипы и маркеры

Карта показывает блипы всех ваших ресурсов, которые видны на большой карте игры, с теми же значками и цветами. Щелчок по блипу ставит на него метку. Кнопка под полем поиска открывает список групп, и любую из них игрок может скрыть. `Config.Blips = false` отключает блипы.

Значки карта берёт из самой игры. Если для блипа там нет картинки, вместо значка будет точка.

### Названия блипов

Игра не сообщает название блипа другим скриптам, поэтому карта показывает стандартное название значка. Чтобы название было вашим, добавьте одну строку в `fxmanifest.lua` ресурса, который создаёт блипы:

```lua
client_scripts {
    '@rnk-map/import.lua',   -- выше ваших скриптов
    'client.lua'
}
```

Так карта узнаёт и категорию блипа, и размеры зон: кругов `AddBlipForRadius` и прямоугольников `AddBlipForArea` с поворотом из `SetBlipRotation`. Другим скриптам игра эти размеры не сообщает, поэтому без этой строки таких зон на карте не будет. Прозрачность зоны карта берёт из `SetBlipAlpha`. Если скрипт её не задал, улицы под зоной остаются видны.

- Вариант `shared_script '@rnk-map/import.lua'` тоже работает.
- Для скриптов на JavaScript нужен `'@rnk-map/import.js'`. Если в ресурсе есть скрипты на обоих языках, добавьте обе строки.
- В работе самого ресурса ничего не меняется. `dependency` для этого не нужен.
- Импорт не видит скрипты на C#, вызовы нативов по хешу и нативы, которые скрипт сохранил в переменную до импорта. Такие блипы на карте есть, но со стандартным названием значка.

### Группы

Группу блипа карта выбирает по значку: `areas`, `shops`, `services`, `vehicles`, `style`, `leisure`, `work`, `property` или `other`. Изменить это можно в `config.lua`. Своё название группы показывается так, как вы его написали:

```lua
Config.BlipCategories = {
    [280] = 'work',
    [304] = 'Банды'
}
```

Если скрипт задаёт блипу свою категорию через `SetBlipCategory` (от 12 и выше) и текст `BLIP_CAT_12` для неё, карта возьмёт это название.

### Свои маркеры

Ресурс может поставить маркер только на эту карту, без блипа на миникарте:

```lua
local function addToMap()
    exports['rnk-map']:SetMarker('bakery', {
        x = 215.0, y = -810.0, label = 'Пекарня', sprite = 52, color = 2, category = 'Работы'
    })
end

-- При запуске этого ресурса и ещё раз после перезапуска карты, потому что маркеры она при этом теряет.
AddEventHandler('onClientResourceStart', function(name)
    if name == GetCurrentResourceName() or name == 'rnk-map' then
        addToMap()
    end
end)

-- Щелчок по маркеру, в том числе при ClickSetsWaypoint = false. Событие получают все ресурсы.
AddEventHandler('rnk-map:markerClicked', function(id, resource)
    if resource == GetCurrentResourceName() then
        print('clicked', id)
    end
end)
```

| Поле       |                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `x`, `y`   | Место.                                                                                                                       |
| `label`    | Текст под курсором.                                                                                                          |
| `sprite`   | Номер [значка блипа](https://docs.fivem.net/docs/game-references/blips/).                                                    |
| `color`    | Номер [цвета блипа](https://docs.fivem.net/docs/game-references/blips/#blip-colors) или цвет как в CSS.                      |
| `icon`     | Адрес своей картинки вместо `sprite`: `https://cfx-nui-my-resource/web/icon.png`. Файл должен быть в `files` вашего ресурса. |
| `category` | Группа: одно из названий выше или своё. Если не указать, берётся группа значка.                                              |

Без `sprite` и `icon` маркер выглядит как булавка. Повторный `SetMarker` с тем же именем меняет маркер, `RemoveMarker('bakery')` убирает его. У разных ресурсов имена могут совпадать. Когда ресурс останавливается, его маркеры исчезают.

### Свои зоны

`SetZone` рисует на этой карте цветную зону: круг, прямоугольник или любую другую фигуру.

```lua
-- Круг: центр и радиус в метрах
exports['rnk-map']:SetZone('base', { x = 120.0, y = -1940.0, radius = 150.0, color = '#ff8000', label = 'Наша база' })

-- Прямоугольник: центр, сторона с запада на восток, сторона с юга на север
-- и поворот против часовой стрелки в градусах
exports['rnk-map']:SetZone('market', { x = 195.0, y = -930.0, width = 250.0, height = 190.0, heading = 70.0, color = 2 })

-- Любая фигура: её углы по порядку, векторами или как { x, y }
exports['rnk-map']:SetZone('turf', {
    points = { vector2(-90.0, -1180.0), vector2(110.0, -1120.0), vector2(250.0, -1250.0), vector2(120.0, -1400.0) },
    color = 46, opacity = 0.5, category = 'Банды'
})

exports['rnk-map']:RemoveZone('market')
```

Остальные поля одинаковы для всех фигур, и каждое можно не указывать:

| Поле       |                                                                                               |
| ---------- | --------------------------------------------------------------------------------------------- |
| `label`    | Название под курсором. Если зоны лежат одна на другой, показывается название самой маленькой. |
| `color`    | Номер цвета блипа или цвет как в CSS.                                                         |
| `opacity`  | Насколько зона закрывает землю, от 0 до 1. Если не указать, улицы под зоной остаются видны.   |
| `category` | Группа: одно из названий выше или своё. Если не указать, это `areas`.                         |

Щелчок по зоне ставит метку в это место, как и в любой другой точке карты. Повторный `SetZone` с тем же именем меняет зону. Создавайте зоны там же, где маркеры: после перезапуска карты их тоже нужно добавить заново, а когда ваш ресурс останавливается, они исчезают. У маркера и зоны может быть одно и то же имя.

## Карта в своём интерфейсе

Другие ресурсы подключают библиотеку прямо из этого ресурса, копировать ничего не нужно. Странице нужны три вещи: таблица стилей, элемент **с высотой** и сам вызов.

`fxmanifest.lua` вашего ресурса:

```lua
fx_version 'cerulean'
game 'gta5'

dependency 'rnk-map'

client_script 'client.lua'
ui_page 'web/index.html'
files { 'web/*' }
```

`web/index.html`:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="https://cfx-nui-rnk-map/web/rnk-map.css" />
    <style>
      #map {
        position: fixed;
        right: 32px;
        bottom: 32px;
        width: 400px;
        height: 300px;
      }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script type="module">
      import { createMap } from 'https://cfx-nui-rnk-map/web/rnk-map.js';

      const map = createMap(document.getElementById('map'), { theme: 'dark', language: 'ru', zoom: 5 });
      map.setMarker('garage', { x: 215, y: -810, label: 'Гараж' });
      map.setFollow(true);

      // Позицию присылает клиентский скрипт.
      window.addEventListener('message', ({ data }) => {
        if (data.action === 'player') map.setPlayer(data.player);
      });
    </script>
  </body>
</html>
```

`client.lua`:

```lua
CreateThread(function()
    while true do
        local ped = PlayerPedId()
        local coords = GetEntityCoords(ped)
        SendNUIMessage({
            action = 'player',
            player = { x = coords.x, y = coords.y, z = coords.z, heading = GetEntityHeading(ped) }
        })
        Wait(200)
    end
end)
```

Все координаты задаются как `{ x, y }` в метрах, это те же числа, что возвращает `GetEntityCoords`. Стрелка плавно едет от одной позиции к другой, поэтому пяти позиций в секунду достаточно. В этом примере карта всегда на экране. Если ваша страница открывается и закрывается, отправляйте позиции, только пока она показывает карту.

Пример простого навигатора, готовый к установке на сервер, лежит в [examples/fivem](examples/fivem/rnk-map-example). Для телефона есть ещё несколько подробностей: [docs/integration.md](docs/integration.md) (на английском).

### React

Скопируйте [useRnkMap.js](examples/react/src/useRnkMap.js) в свой проект. Он загружает библиотеку вместе со стилями и убирает карту вместе с компонентом.

```jsx
import { useEffect } from 'react';
import { useRnkMap } from './useRnkMap.js';

export function PhoneMap({ player, theme }) {
  const { box, map } = useRnkMap({ theme, center: player, zoom: 5 });

  useEffect(() => map?.setPlayer(player), [map, player]);
  useEffect(() => map?.setTheme(theme), [map, theme]);

  return <div ref={box} style={{ height: 400 }} />;
}
```

Весь проект на Vite лежит в [examples/react](examples/react).

### Vue

Добавьте стили в `index.html`: `<link rel="stylesheet" href="https://cfx-nui-rnk-map/web/rnk-map.css" />`

```vue
<script setup>
import { onMounted, onUnmounted, useTemplateRef, watch } from 'vue';

const props = defineProps({ player: Object, theme: String });
const box = useTemplateRef('box');
// Обычная переменная. Внутри ref() и reactive() карта не работает.
let map = null;
let isGone = false;

onMounted(async () => {
  // Этот комментарий не даёт Vite обрабатывать адрес.
  const { createMap } = await import(/* @vite-ignore */ 'https://cfx-nui-rnk-map/web/rnk-map.js');
  if (isGone) return;
  map = createMap(box.value, { theme: props.theme, center: props.player, zoom: 5 });
  map.setPlayer(props.player);
  map.setFollow(true);
});

onUnmounted(() => {
  isGone = true;
  map?.destroy();
});

watch(
  () => props.player,
  (player) => map?.setPlayer(player),
);
watch(
  () => props.theme,
  (theme) => map?.setTheme(theme),
);
</script>

<template>
  <div ref="box" style="height: 400px"></div>
</template>
```

## Замена тайлов в Leaflet

Слой работает с тем Leaflet, который уже есть на вашей странице. Подключите стили и замените одну строку:

```js
import { createLeafletLayer } from 'https://cfx-nui-rnk-map/web/rnk-map-leaflet.js';

// Было: L.tileLayer('tiles/{z}/{x}/{y}.png').addTo(map);
const world = createLeafletLayer(L, { theme: 'dark', language: 'ru' }).addTo(map);
```

Маркеры, всплывающие окна, уровни масштаба и обработчики событий менять не нужно. Масштаб слой берёт из вашей карты. Условие одно: места на ней заданы как `[y, x]` в метрах игры, то есть `L.latLng(coords.y, coords.x)`. Если ваша карта считает в других единицах, прочитайте [docs/integration.md](docs/integration.md#a-leaflet-map-with-other-units).

Для новой карты Leaflet возьмите `L.CRS.Simple` и задайте `minZoom: -6` или возьмите CRS из [docs/integration.md](docs/integration.md#a-leaflet-map-with-other-units).

Слой можно совмещать со своими тайлами. Например, спутниковые тайлы закроют рисунок карты, а названия останутся поверх них. Спутниковых тайлов в проекте нет. Подробности: [docs/integration.md](docs/integration.md#your-own-tiles-with-the-layer).

## Маркеры и маршруты

![Диспетчерская панель с маркерами и маршрутом](images/dispatch.jpg)

```js
// Добавить или передвинуть маркер. Значок может быть картинкой или вашим элементом. null убирает маркер.
map.setMarker('unit-12', { x: 428, y: -981, icon: 'police.png', label: '12-A' });
map.onMarkerClick((id) => console.log(id));

// Маршрут между двумя местами, например для такси или диспетчера.
const route = await map.findRoute({ x: 428, y: -981 }, { x: -711, y: -912 });
if (route) {
  console.log(route.distance, 'метров', route.duration, 'секунд', route.nextTurn.instruction);
  map.setRoute(route);
  map.fitBounds(route.points);
}

// Навигация: маршрут обновляется по мере движения игрока, позицию задаёт setPlayer.
map.onProgress(({ distance, nextTurn, arrived }) => {
  console.log(arrived ? 'Вы на месте' : `${Math.round(nextTurn.distance)} м: ${nextTurn.instruction}`);
});
await map.navigateTo({ x: -711, y: -912 });
```

Все функции описаны в [docs/api.md](docs/api.md) (на английском).

## Почтовые индексы

![Почтовые индексы на карте](images/postals.jpg)

Карта знает 1688 индексов. По умолчанию они выключены:

```js
// 'hover': индекс и улица под курсором. 'always': индексы видны на карте примерно с масштаба 5. 'off': без индексов.
const map = createMap(element, { postals: 'always' });
map.setPostals('hover');

// Ближайший индекс, например для вызова в диспетчерской панели.
const { code, street, distance } = await map.nearestPostal({ x: 215, y: -810 });

// Место по индексу, например для поля поиска. null, если такого индекса нет.
const found = await map.findPostal('8053');
if (found) map.setView(found.at, 6);
```

Обе функции работают и при `'off'`. У слоя для Leaflet та же настройка и те же функции.

Можно добавить и свои индексы, числом или текстом. На вашей странице они относятся к одной карте:

```js
map.setPostal('LS-12', { x: 215, y: -810 }); // Добавляет или передвигает индекс. null убирает его, в том числе индекс самой карты.
```

Для карты ресурса есть экспорты. Поле поиска принимает индексы длиной до 8 знаков:

```lua
exports['rnk-map']:SetPostal('LS-12', 215.0, -810.0)   -- добавляет или передвигает индекс
exports['rnk-map']:RemovePostal('8053')                -- убирает индекс, в том числе индекс самой карты
```

Когда ваш ресурс останавливается, индексы становятся прежними. После перезапуска `rnk-map` вызовите экспорты снова, как в [примере выше](#свои-маркеры).

Индексы и их места взяты с [карты почтовых индексов от Virus_City](https://forum.cfx.re/t/release-postal-code-map-minimap-new-improved-v1-3/147458). Если на вашем сервере все индексы другие, замените файл `web/data/postals.json`: это список вида `["1000", x, y]`.

Чего маршруты не знают:

- Они идут по дорогам для машин. Пешеходных дорожек, лодок и самолётов нет.
- Им известны только дороги оригинальной игры. Дорог, ворот и островов, добавленных вашим сервером, в них нет, а перекрытые вами дороги считаются открытыми.
- Они начинаются и заканчиваются на ближайшей дороге, не дальше 1000 м от заданной точки.
- Линия игры на миникарте может пойти иначе.
- Время примерное: оно рассчитано по типу дороги. Пробок оно не учитывает.

## Цвета и языки

Цвета задаются CSS-переменными на элементе карты. Если меняете их позже, вызовите `map.setTheme(...)`:

```css
#map {
  --rnk-map-route: #3ecf8e;
  --rnk-map-player: #ff9f0a;
}
```

Все переменные: [docs/colours.md](docs/colours.md). Новый язык добавляется одним JSON-файлом: [docs/language.md](docs/language.md).

## Экспорты и события

Для клиентских скриптов на Lua и JavaScript. Они работают с полной картой ресурса.

```lua
exports['rnk-map']:Open()                 -- true; false, если курсор занят другой страницей или открыто меню паузы
exports['rnk-map']:Close()
exports['rnk-map']:IsOpen()
exports['rnk-map']:SetWaypoint(x, y)      -- метка игры
exports['rnk-map']:ClearWaypoint()

exports['rnk-map']:SetMarker(id, marker)  -- см. «Свои маркеры»
exports['rnk-map']:RemoveMarker(id)
exports['rnk-map']:SetPostal(code, x, y)  -- см. «Почтовые индексы»
exports['rnk-map']:RemovePostal(code)

AddEventHandler('rnk-map:markerClicked', function(id, resource) end)
AddEventHandler('rnk-map:waypointChanged', function(x, y) end)   -- x равен nil, если метки больше нет
AddEventHandler('rnk-map:closed', function() end)
```

Событие `waypointChanged` срабатывает, когда метку меняет карта или экспорт. Метку, которую игрок поставил в меню паузы, ресурс замечает, только пока карта открыта.

## Вопросы

**Карта пустая.** Посмотрите вниз карты: причина написана в красной полосе и в консоли (F8). Если нет ни полосы, ни карты, значит, у элемента нулевая высота. Задайте высоту в своём CSS.

**«cannot load .../ground.bin».** Нет файлов карты. Возьмите `rnk-map.zip` из релиза, а не исходный код.

**На моей странице ничего не загружается.** Ресурс `rnk-map` должен быть запущен, а его папка должна называться именно так: имя входит в адрес `https://cfx-nui-rnk-map/`.

**После `restart rnk-map` мой ресурс остановлен.** FiveM останавливает каждый ресурс, у которого `rnk-map` указан в `dependency`. Запустите свой снова командой `ensure`.

**«needs WebGL2».** В браузере внутри игры нет аппаратного ускорения. Так бывает со старыми драйверами видеокарты и на виртуальных машинах.

**Сколько памяти занимает карта?** От 20 до 40 МБ видеопамяти в телефоне и около 100 МБ на весь экран Full HD. `map.destroy()` возвращает её, поэтому уничтожайте карту, когда скрываете её.

**Можно ли показать несколько карт?** Да. На странице может быть до 16 холстов WebGL, каждая карта занимает один.

**Есть ли пакет npm?** Нет. Файлы отдаёт ресурс, поэтому у всех страниц сервера одна версия.

**Можно ли положить копию в свой ресурс?** Да, если он бесплатный. См. [docs/integration.md](docs/integration.md#a-copy-in-your-own-resource) и условия ниже.

## Работа над кодом

Нужен Node 22.18 или новее.

```sh
npm install
npm run data     # файлы карты из релиза этой версии
npm run build    # dist/ и release/
npm start        # страница ресурса и примеры в вашем браузере
npm run check    # формат, типы, тесты и сборка
```

`npm run test:browser` проверяет страницы в Chromium 103: это тот самый браузер, что встроен в FiveM. Сначала укажите в `RNK_MAP_CHROMIUM` путь к его `chrome.exe`. Сборка и тесты работают и без файлов карты.

| Папка             |                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src`             | Библиотека на TypeScript.                                                                                                                                          |
| `resource`        | Ресурс FiveM. Сборка кладёт в него библиотеку и файлы карты.                                                                                                       |
| `examples`        | Обычный JavaScript, Leaflet, React и ресурс FiveM.                                                                                                                 |
| `docs`            | [API](docs/api.md), [встраивание](docs/integration.md), [языки](docs/language.md), [цвета](docs/colours.md), [файлы карты](docs/data-files.md), всё на английском. |
| `scripts`, `test` | Сборка и тесты.                                                                                                                                                    |

## Условия

Код под [лицензией MIT](LICENSE). Используйте его в бесплатных и платных ресурсах.

Файлы карты (`ground.bin`, `labels.json`, `roads.bin`) бесплатны и останутся бесплатными. Рисунок, узлы дорог и названия в них принадлежат Rockstar Games, и проект не даёт на них лицензию. Не продавайте файлы карты и не включайте их в платную сборку. Платный ресурс может использовать код и попросить своих покупателей скачать файлы карты из нашего релиза. Полный текст: [NOTICE.md](NOTICE.md) (на английском).

Почтовые индексы взяты с [карты Virus_City](https://forum.cfx.re/t/release-postal-code-map-minimap-new-improved-v1-3/147458). Сохраните это указание, если передаёте их дальше.

Автор: Reizen. Вопросы: [Discord](https://discord.gg/Sh8aZhGzQ2).

Проект не связан с Rockstar Games и Cfx.re и не одобрен ими.
