<p align="center">
  <a id="rizz"></a>
  <a id="top"></a>
  <picture>
    <source media="(max-width: 576px) and (prefers-color-scheme: light) and (prefers-reduced-motion: reduce)" srcset="docs/art/cover-mobile-light.png">
    <source media="(max-width: 576px) and (prefers-reduced-motion: reduce)" srcset="docs/art/cover-mobile.png">
    <source media="(max-width: 576px) and (prefers-color-scheme: light)" srcset="docs/art/cover-mobile-light.gif">
    <source media="(max-width: 576px)" srcset="docs/art/cover-mobile.gif">
    <source media="(prefers-color-scheme: light) and (prefers-reduced-motion: reduce)" srcset="docs/art/cover-light.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/cover.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/art/cover-light.gif">
    <img src="docs/cover.gif" alt="Rizz — форум и маркет цифровых товаров" width="100%">
  </picture>
</p>

<p align="center">
  <a href="#start"><strong>Запуск</strong></a> ·
  <a href="#gallery"><strong>Галерея</strong></a> ·
  <a href="#escrow"><strong>Гарант</strong></a> ·
  <a href="docs/setup.md"><strong>Сервер</strong></a> ·
  <a href="#stats"><strong>Статистика</strong></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22">
  <img src="https://img.shields.io/badge/Express-000000?logo=express&logoColor=white" alt="Express">
  <img src="https://img.shields.io/badge/EJS-B4CA65?logo=ejs&logoColor=white" alt="EJS">
  <img src="https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white" alt="SQLite">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-all_rights_reserved-lightgrey" alt="All Rights Reserved"></a>
</p>

<p align="center">
  <a href="https://rnsnwk-afk.github.io/rizz-market/"><img src="docs/showcase/site.svg" alt="Обзор" width="115"></a> &nbsp; <a href="https://t.me/cunemu"><img src="docs/showcase/dm.svg" alt="Написать в Telegram" width="222"></a>
</p>

<p align="center">
  <a href="https://rnsnwk-afk.github.io/rizz-market/#flow"><picture><source media="(prefers-color-scheme: light)" srcset="docs/showcase/demo-light.svg"><img src="docs/showcase/demo.svg" alt="Каталог → Проверка → Выплата" width="100%"></picture></a>
</p>

У каждого участника **Rizz** один профиль для форума и маркета. Перед покупкой можно почитать отзывы о продавце и его ответы в темах. После оплаты у заказа появляется свой чат.

<p align="center">
  <picture>
    <source media="(max-width: 576px) and (prefers-color-scheme: light)" srcset="docs/art/market-mobile-light.png">
    <source media="(max-width: 576px)" srcset="docs/art/market-mobile-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/art/market-light.png">
    <img src="docs/art/market-dark.png" width="100%" alt="Каталог Rizz и карточка Telegram Premium с ценой и условиями гарантии">
  </picture>
</p>

<p align="center">
  <a href="docs/screens/market.png">Тёмная тема</a> ·
  <a href="docs/screens/light.png">Светлая тема</a> ·
  <a href="docs/screens/product-mobile.png">Товар</a>
</p>

## <a id="start"><img src="docs/art/terminal.svg" alt="" width="36" align="absmiddle"></a>Запуск

Понадобятся **Node.js 22.13+** и **npm**. Сервер на Express собирает страницы из шаблонов EJS и хранит данные в SQLite. Отдельной сборки фронтенда нет.

```bash
git clone https://github.com/rnsnwk-afk/rizz-market.git
cd rizz-market
npm ci
npm run seed
HOST=127.0.0.1 npm start
```

Откройте [localhost:3000](http://localhost:3000). Для разработки с перезапуском сервера используйте `HOST=127.0.0.1 npm run dev`.

> [!IMPORTANT]
> Это локальная демонстрация с тестовым балансом. У демоаккаунтов общие пароли. Перед открытием доступа извне создайте чистую базу, зарегистрируйте администратора и отключите тестовые пополнения. [Подготовка к запуску](docs/setup.md#перед-публикацией)

<details>
<summary><strong>Демоаккаунты и пример сделки</strong></summary>

У покупателя (`buyer`), продавца (`seller`) и модератора (`moder`) общий пароль `password123`. Для входа администратором используйте логин `admin` и пароль `admin12345`.

Войдите как **buyer** и откройте **Меню → Мои покупки**. В демобазе уже есть заказ на гарантии. Откройте его, проверьте данные товара и попробуйте отправить сообщение продавцу. В **Кошельке** можно посмотреть историю списаний.

</details>

## <a id="gallery"><img src="docs/art/gallery.svg" alt="" width="36" align="absmiddle"></a>Галерея

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/art/gallery-light.png">
    <img src="docs/art/gallery-dark.png" width="100%" alt="Rizz на телефоне. Лента форума, отзывы о продавце KeyMaster и покупки с разными статусами гарантии">
  </picture>
</p>

<p align="center">
  <a href="docs/screens/forum-mobile.png">Форум</a> ·
  <a href="docs/screens/reviews-mobile.png">Отзывы</a> ·
  <a href="docs/screens/orders.png">Покупки</a>
</p>

<details>
<summary><strong>Маркет</strong> · товар и продавец</summary>

В каталоге можно сравнить цены, рейтинг продавцов и сроки гарантии. В карточке товара видны условия выдачи, отзывы покупателей и другие предложения продавца.

![Карточка Telegram Premium с отзывами о продавце](docs/screens/product.png)

[Каталог на телефоне](docs/screens/market-mobile.png) · [Условия покупки](docs/screens/product-mobile.png)

</details>

<details>
<summary><strong>Форум</strong> · темы и розыгрыши</summary>

В ленте можно переключаться между свежими и горячими темами, искать разделы и менять порядок обсуждений. В темах доступны цитаты, BBCode, упоминания, лайки и подписки на ответы.

![Лента обсуждений](docs/screens/forum.png)

[Открыть тему](docs/screens/topic.png) · [Посмотреть розыгрыши](docs/screens/giveaways.png)

</details>

<details>
<summary><strong>Кабинет</strong> · профиль и кошелёк</summary>

В профиле видны публикации, объявления, отзывы и статистика сделок. В кошельке отдельно показаны доступные средства, удержания и заявки на вывод.

![Профиль участника](docs/screens/profile.png)

[Мои покупки](docs/screens/orders.png) · [История операций](docs/screens/wallet.png)

</details>

## <a id="escrow"><img src="docs/art/shield.svg" alt="" width="36" align="absmiddle"></a>Гарант

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/art/escrow.png">
    <img src="docs/art/escrow.gif" width="100%" alt="Обычный ход сделки. После оплаты гарант удерживает деньги на время проверки, затем продавец получает выплату.">
  </picture>
</p>

Покупатель получает данные товара сразу после оплаты. Продавец видит сумму за вычетом комиссии, но пока не может её потратить.

- **Выплата** поступает на баланс продавца, когда покупатель подтверждает заказ или срок гарантии истекает без спора.
- **Возврат** может оформить сам продавец. Покупателю вернётся полная стоимость товара.
- **Спор** приостанавливает выплату. Покупатель может открыть его в течение гарантии. Модератор изучает переписку и решает, кому перечислить деньги.

Денежные суммы хранятся в копейках. [Логика сделок](src/services/escrow.js) и [история проводок](src/db.js) используют транзакции SQLite.

## <a id="project"><img src="docs/art/folder.svg" alt="" width="36" align="absmiddle"></a>Устройство проекта

- [`src/server.js`](src/server.js) — запуск Express и фоновых задач.
- [`src/routes`](src/routes) — форум, маркет, кошелёк, сообщения и администрирование.
- [`src/services`](src/services) — сделки, розыгрыши и группы участников.
- [`views`](views) — страницы и общие элементы на EJS.
- [`public`](public) — стили, браузерные скрипты, шрифты и графика.

[Переменные окружения и хранение данных](docs/setup.md) · [Шрифты и иконки](docs/credits.md)

## <a><img src="docs/art/scroll.svg" width="36" alt="" align="absmiddle"></a>Права на проект

© 2026 rnsnwk-afk · [All Rights Reserved](LICENSE)

Все права на оригинальный код, графику и документацию Rizz защищены. Для использования проекта нужно письменное разрешение правообладателя с учётом исключений, указанных в [LICENSE](LICENSE). Для [сторонних материалов](docs/credits.md) действуют их собственные условия.

<p align="center">
  <img src="docs/showcase/line.svg" alt="" width="100%">
</p>

<a id="stats"></a>

<details>
<summary><strong>Статистика проекта · языки, коммиты и календарь</strong></summary>

<p align="center">
  <a href="https://github.com/rnsnwk-afk/rizz-market/stargazers"><img src="https://img.shields.io/github/stars/rnsnwk-afk/rizz-market?style=flat&amp;label=%D0%B7%D0%B2%D1%91%D0%B7%D0%B4%D1%8B&amp;labelColor=202E3D&amp;color=62edbc" alt="Звёзды GitHub"></a>
  <a href="https://github.com/rnsnwk-afk/rizz-market/forks"><img src="https://img.shields.io/github/forks/rnsnwk-afk/rizz-market?style=flat&amp;label=%D1%84%D0%BE%D1%80%D0%BA%D0%B8&amp;labelColor=202E3D&amp;color=62edbc" alt="Форки GitHub"></a>
  <a href="https://github.com/rnsnwk-afk/rizz-market/commits/main/"><img src="https://img.shields.io/github/last-commit/rnsnwk-afk/rizz-market/main?style=flat&amp;label=%D0%BA%D0%BE%D0%BC%D0%BC%D0%B8%D1%82&amp;labelColor=202E3D&amp;color=62edbc" alt="Последнее изменение в main"></a>
  <a href="https://github.com/rnsnwk-afk/rizz-market/tree/main"><img src="https://img.shields.io/github/repo-size/rnsnwk-afk/rizz-market?style=flat&amp;label=%D1%80%D0%B0%D0%B7%D0%BC%D0%B5%D1%80&amp;labelColor=202E3D&amp;color=62edbc" alt="Размер репозитория"></a>
  <a href="https://github.com/rnsnwk-afk/rizz-market/releases"><img src="https://img.shields.io/github/downloads/rnsnwk-afk/rizz-market/total?style=flat&amp;label=%D0%B7%D0%B0%D0%B3%D1%80%D1%83%D0%B7%D0%BA%D0%B8&amp;labelColor=202E3D&amp;color=62edbc" alt="Загрузки вложений релизов"></a>
  <a href="https://github.com/rnsnwk-afk/rizz-market/actions"><img src="https://github.com/rnsnwk-afk/rizz-market/actions/workflows/pages/pages-build-deployment/badge.svg" alt="Публикация сайта"></a>
</p>

<p align="center">
  <a href="https://rnsnwk-afk.github.io/rizz-market/#stats"><picture><source media="(prefers-color-scheme: light)" srcset="docs/showcase/chart-light.svg"><img src="docs/showcase/chart.svg" alt="6 коммитов в main. Языки проекта — JavaScript, EJS, CSS" width="100%"></picture></a>
</p>

<p align="center">
  <a href="https://rnsnwk-afk.github.io/rizz-market/#stats"><picture><source media="(prefers-color-scheme: light)" srcset="docs/showcase/grid-light.svg"><img src="docs/showcase/grid.svg" alt="Календарь активности. Активных дней — 1, рекорд подряд — 1" width="100%"></picture></a>
</p>

<p align="center">
  <a href="https://rnsnwk-afk.github.io/rizz-market/#stats"><picture><source media="(prefers-color-scheme: light)" srcset="docs/showcase/events-light.svg"><img src="docs/showcase/events.svg" alt="Коммиты за последние 30 дней — 6" width="100%"></picture></a>
</p>

<p align="center">
  <a href="https://github.com/rnsnwk-afk/rizz-market/tree/main"><picture><source media="(prefers-color-scheme: light)" srcset="docs/showcase/terminal-light.svg"><img src="docs/showcase/terminal.svg" alt="Клонировать rizz-market через Git" width="100%"></picture></a>
</p>

Данные на 19 декабря 2026 г. Учтены коммиты в [основной ветке](https://github.com/rnsnwk-afk/rizz-market/commits/main/). Доли языков рассчитаны по объёму кода в GitHub Linguist.

<p align="center">
  <a href="https://rnsnwk-afk.github.io/rizz-market/#stats">Статистика на сайте</a> · <a href="https://github.com/rnsnwk-afk/rizz-market/activity">Активность</a> · <a href="https://github.com/rnsnwk-afk/rizz-market/actions">Сборки</a> · <a href="https://github.com/rnsnwk-afk/rizz-market/releases">Релизы</a>
</p>

</details>

<p align="center">
  <a href="https://rnsnwk-afk.github.io/rnsnwk-afk/"><picture><source media="(prefers-color-scheme: light)" srcset="docs/showcase/chase-light.svg"><img src="docs/showcase/chase.svg" alt="Все проекты severom" width="100%"></picture></a>
</p>

<p align="center">
  <a href="https://github.com/rnsnwk-afk/rizz-market/discussions"><img src="docs/showcase/discuss.svg" alt="Обсудить" width="133"></a> &nbsp; <a href="https://github.com/rnsnwk-afk/rizz-market/releases/tag/showcase-2026.12"><img src="docs/showcase/assets.svg" alt="Оформление" width="161"></a>
</p>

<p align="center">
  <a href="https://rnsnwk-afk.github.io/rnsnwk-afk/">Портфолио</a> · <a href="https://github.com/rnsnwk-afk/rizz-market/releases">Релизы</a> · <a href="LICENSE">Лицензия</a> · <a href="docs/showcase/README.md">Об оформлении</a>
</p>

<p align="center">
  <a href="#top"><picture><source media="(prefers-color-scheme: light)" srcset="docs/showcase/footer-light.svg"><img src="docs/showcase/footer.svg" alt="Наверх" width="100%"></picture></a>
</p>
