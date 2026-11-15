# Практика индустрии подтверждает компоненты и меняет типы

У специалистов по азартным играм нет одного общего списка типов промоакций. Бонусные платформы задают от 4 до 10 «бонусных инструментов» (bonus instruments). CRM- и gamification-вендоры задают «механики вовлечения» (engagement mechanics). CRM (customer relationship management) — это софт, через который оператор запускает кампании для игроков. Регуляторы делят офферы по продукту, а не по механике. Операторы используют брендовые названия. Если сравнить с этой практикой, **компонентная модель BetPromoAI верна**. Реальные офферы собраны из нескольких бонусов, и у каждого свои условия. При этом британский регулятор оценивает весь оффер как один стимул. **Список из 43 типов в целом годится как список механик, но в нём две ошибки.** Первая: он смешивает в одном списке четыре разных вопроса. Это какая механика, какая награда, для кого оффер и к какому событию он привязан. Вторая: он привязывает колёса, prize drops, джекпоты и freeroll к одной вертикали, а индустрия запускает их во всех вертикалях. Эти две ошибки объясняют большую часть спорных ответов парсера. Мы рекомендуем 38 типов вместо 43. Это значит: 27 оставить как есть, 4 открыть для всех вертикалей, 4 переименовать или переопределить, объединить leaderboard и tournament в один тип, 6 убрать (большинство станут полями) и 2 добавить (bet-and-get, predictor game). По спорным случаям эталон (ground truth), подготовленный ИИ, прав в большинстве случаев со скудными карточками. Opus прав, что «колесо» (wheel) — это механика mystery reward. Оба прогона правы, что датированное увеличение джекпота — это промоакция. **Около 4 записей ground truth нужно изменить сейчас, и ещё около 20 — после изменения таксономии** (плюс переименование типа во всех leaderboard и tournament, если их объединят). Ни один профессионал в области гемблинг-промо пока ничего из этого не подтвердил. Каждое суждение, которому нужно такое подтверждение, имеет номер вопроса (Q1–Q20). Вопросы собраны в конце.

## Как читать этот отчёт

**Для кого он.** Сначала его читает владелец проекта. Затем его читают профессионалы гемблинг-промо и подтверждают или исправляют.

**Виды источников, от самых сильных к самым слабым:**

| Источник | Примеры | Насколько ему доверять |
|---|---|---|
| Файлы проекта | таксономия, схема, фикстуры, записи прогонов парсера | Точно. Они показывают, что делает система, а не что правильно. |
| Регуляторы и юридические фирмы | UKGC, ASA, Spelinspektionen, Irwin Mitchell | Сильный источник для юридических категорий. Регуляторы не задают списка типов бонусов. |
| Документация платформ и CRM-вендоров | SOFTSWISS, Altenar, Fast Track, Optimove, Smartico | Сильный источник того, как индустрия называет вещи. Большинство полных списков типов закрыты логином. |
| Отраслевые СМИ | iGaming Business, European Gaming, PokerNews, Pokerfuse, Gambling Insider | Хорошо. Часто основаны на пресс-релизах. |
| Сайты аффилиатов | OLBG, Goal.com, Action Network, Casinos.com | Самый слабый. Полезен для потребительской лексики. Некоторые находки взяты только из сниппетов поиска. |

**Метки в таблицах.**

| Метка | Значение |
|---|---|
| GT | Ground truth (эталон): `fixtures/<id>/expected.json`. Подготовлен Claude, проверен владельцем и вторым проходом ИИ. **Ни один эксперт по гемблингу его не проверял** ([PROVENANCE](../fixtures/PROVENANCE.md)). |
| S3 | Прогон 3 Sonnet 5.5 по корпусу (`fixtures/parser-runs/archive/sonnet-5-5-run3/`). Он шёл по старым правилам порядка компонентов и длины текстовых полей. |
| OP | Прогон Opus 5.5 (`fixtures/parser-runs/acceptance/full/`). |
| Прогоны 1–2 | Более ранние прогоны Sonnet. Сохранились только итоги (точность типов 79.8% и 83.2%), поэтому проверить их по каждому случаю нельзя ([PROGRESS.md](../PROGRESS.md)). |
| Проверка: Qn | Это суждение нужно подтвердить у профессионала. Qn — номер вопроса в конце. |
| Уверенность | Высокая / Средняя / Низкая: наша уверенность в решении до проверки экспертом. |

**Ключевые термины** (для читателей, которые не специалисты по гемблингу):

| Термин | Значение |
|---|---|
| Accumulator ("acca"); "express" в СНГ; "parlay" в США | Одна ставка, которая объединяет несколько исходов («ног», legs). Должны выиграть все ноги. |
| Free bet / bonus bet / bet credit | Ставка за счёт оператора. Обычно выплачивается только прибыль, без суммы ставки. |
| Wagering requirement (вейджер) | Сколько раз нужно проставить бонус, прежде чем его можно вывести. |
| Rake / rakeback | Комиссия, которую покер-рум берёт с каждого банка / доля этой комиссии, которую возвращают игроку. |
| Freeroll; buy-in | Турнир с бесплатным входом; плата за вход в турнир. |
| Сетевая промоакция (network promotion) | Кампания, которую оплачивает провайдер игр и которая идёт сразу на многих сайтах операторов, например Pragmatic Play "Drops & Wins". |
| Prize drop | Случайный приз игроку за подходящий спин или ставку. Без рейтинга. |
| Leaderboard / race | Игроков ранжируют по очкам за период. Призы получают верхние места. |

**Одно правило задаёт рамку для каждого решения.** Практика индустрии говорит нам, что *значит* каждый тип. Но тип карточки всё равно определяет текст страницы. Проект запрещает заполнять пробелы внешними знаниями об операторе или продукте ([CLAUDE.md](../CLAUDE.md), правило 2; [rules.ts](../packages/parser/src/rules.ts)). Поэтому, если на карточке есть только брендовое название, довода «индустрия предположила бы X» недостаточно, чтобы присвоить тип.

## Профессионалы классифицируют промоакции по четырём отдельным осям, а не по одному списку

Публичного стандарта нет. Единственный ясный публичный список типов от платформы — это **список спортбука SOFTSWISS**: Wager Bonus, Express Bet of the Day, Comboboost, Freebet (подтипы No Risk / AllWin / OnlyWin), Bet Insurance и Cashback, плюс «эксклюзивные» Hunting Bonus, Lootbox и Freebet Booster ([SOFTSWISS](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)). Altenar называет четыре типа для спортбука: Deposit Bonus, Risk-Free Bets, Multiple Bonus и Cashback ([Altenar](https://altenar.com/blog/sportsbook-features-guide-bonus-engine/)). Atlaslive публикует два списка по 8 типов: один для казино и один для спортбука ([Atlaslive](https://atlaslive.tech/content-hub/types-of-bonuses-in-online-casino-and-sports-betting-platforms-compliance-landscape)). BetConstruct, EveryMatrix, Kambi и другие не публикуют список типов; их списки находятся внутри бэк-офисов операторов ([BetConstruct Spring BME](https://www.betconstruct.com/spring-bme)). Платной аналитической таксономии (H2, Eilers & Krejcik) в открытых источниках не нашлось. Поэтому **нет опубликованной таксономии конкурентов, с которой можно было бы сверяться**.

Зато источники согласны в том, *как* классифицировать. Если сравнить их списки, снова и снова появляются четыре оси:

| Ось | На какой вопрос отвечает | Кто её использует | Примеры |
|---|---|---|---|
| **Механика** | Как зарабатывается ценность? | Операторы, аффилиаты, исследователи | odds boost, acca insurance, prize drop, турнир, колесо |
| **Форма награды (инструмент)** | Что получает игрок? | Bonus engines | бонусные деньги с вейджером, free bet, фриспины, кэш, очки, билеты |
| **Триггер / аудитория** | Кто получает и когда? | Bonus engines, CRM | регистрация, N-й депозит, день рождения, проигрыш, VIP-уровень |
| **Продукт** | Какой гемблинг-продукт? | Регуляторы | UKGC: betting, bingo, casino, lotteries |

Доказательства того, что эти оси надо разделять, прямые. Cashback у SOFTSWISS "paid as a freebet or wager bonus", то есть механика (возврат проигрыша) и форма награды разделены ([SOFTSWISS](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)). Fast Track начисляет турнирные призы "as Bonuses", то есть турнир — это механика, а бонус — награда ([Fast Track](https://www.fasttrack.ai/en/resources/knowledge-base/rewards/tournaments)). Типы наград Gamanza (Tokens, XP Points, Boosters, Bonus Offers, Cash Rewards, Minigames) передают бонусы из "your external Bonus Engine" ([Gamanza](https://resources.gamanzaengage.com/gamification/reward-types)). SOFTSWISS считает варианты расчёта freebet **подтипами одного типа**, а не отдельными типами.

**У каждой вертикали своя лексика.** Таблица ниже кратко показывает, как говорят профессионалы в каждой области.

| Вертикаль | Как профессионалы называют и группируют промоакции | Ключевые источники |
|---|---|---|
| Sportsbook | Преобладают брендовые названия (bet365 "Bet Boost", Paddy Power "2-Up" и "Super Sub", FanDuel "No Sweat"). Одна и та же метка может значить противоположное: "risk-free bet" у Altenar — это ставка за счёт оператора, а в потребительской лексике США и Великобритании — возврат первой ставки. Поэтому классификация должна идти по механике, а не по метке. | [Altenar](https://altenar.com/en-us/blog/sportsbook-features-guide-bonus-engine); [Action Network](https://www.actionnetwork.com/education/what-does-each-sportsbook-bonus-mean); [Gambling Insider](https://www.gamblinginsider.com/magazine/854/paddy-powers-super-sub-changing-the-game) |
| Казино | Два слоя: бонусные *инструменты* (deposit match, фриспины, cashback, no-deposit) и *механики вовлечения* (турниры, drops, колёса, миссии). Сетевые кампании за счёт провайдеров — большая отдельная категория. | [CasinoBeats/SOFTSWISS](https://casinobeats.com/2021/07/30/softswiss-how-bonuses-are-keeping-players-in-the-game/); [Racing Post](https://www.racingpost.com/online-casino/articles/drops-and-wins-slots) |
| Live-казино | В основном общие механики (cashback, турниры, drops), ограниченные live-играми. "Lucky numbers" и множители обычно — функции игры, а не промоакции. | [Gambling Insider](https://www.gamblinginsider.com/press/11691/pragmatic-play-levels-up-drops-wins-with-game-changing-1000000-monthly-prize-pool); [European Gaming](https://europeangaming.eu/portal/latest-news/2023/12/06/148868/pragmatic-play-multiplies-the-excitement-with-lucky-6-roulette/) |
| Покер | Устойчивый набор: rakeback, freeroll, leaderboard (их также называют "rake races"), bad beat jackpot, splash pots / cash drops, high-hand bonuses. Профессионалы отделяют их от игровых форматов, таких как множители Spin & Go и сателлиты. | [PokerNews](https://www.pokernews.com/strategy/casino-poker-for-beginners-high-hand-bonus-bad-beat-jackpot-21976.htm); [Pokerfuse](https://pokerfuse.com/news/poker-room-news/212073-how-ggpoker-will-give-away-7500000-prizes-month-your/) |
| Бинго | Три слоя: бесплатная игра (билеты, бесплатные комнаты), события в комнатах (билеты по 1p, buy-one-get-one-free, гарантированные игры, джекпот-вечера) и офферы «онлайн → клуб» (ваучеры в клуб). | [OLBG](https://www.olbg.com/news/bingo-promotions-week-1p-tickets-bogof-sales-and-1000-jackpots-across-top-sites) |
| Кросс-вертикальное вовлечение | CRM-вендоры задают миссии, турниры, колёса, мини-игры со скретч-картами, уровни и магазины очков. Британский закон разделяет лотерею (платно, случай), бесплатный розыгрыш (без оплаты) и призовой конкурс (навык). Refer-a-friend (награда игроку) чётко отделён от партнёрской программы (B2B-канал маркетинга). | [Optimove](https://www.optimove.com/resources/learning-center/gamification-in-igaming); [Irwin Mitchell](https://prodvercel.irwinmitchell.com/business/licensing/betting-gaming/prize-draws); [Track360](https://www.track360.io/learn/refer-a-friend-program-design/referral-vs-affiliate-programs) |

**Академический подход присваивает каждому офферу один тип.** Hing et al. (2015) закодировали 223 австралийских беттинг-стимула примерно в 15 общих типов. Самые крупные: офферы с возвратом ставки (27%), офферы при регистрации (13%), повышенные коэффициенты (13%) и повышенные выигрыши (12%). В список также входят «выплата, даже если вы не выиграли» (early payout), happy hour, refer a friend и free bets за прогноз исхода матча ([Hing et al. 2015](https://silo.tips/download/review-and-analysis-of-sports-and-race-betting-inducements)). Компонентной модели в нём нет, и он охватывает только спорт и скачки.

## Компонентная модель соответствует тому, как офферы строятся и регулируются

**Офферы — это отдельные бонусы под одним заголовком.** Flush даёт каждому из первых трёх депозитов свой процент совпадения, свой максимум и своё согласие на участие (opt-in) ([Flush](https://intercom.help/flush/en/articles/8291022-flush-welcome-bonus)). По имеющимся данным, в казино-пакете Marathonbet к бонусу применяется вейджер 35x, а к выигрышам со спинов — 30x ([гайд аффилиата](https://intercom.help/promocodebonus/en/articles/16207572-marathonbet-bonus-code-welcome100-casino-package-terms-2026)). Wildz продаёт "100% match up to 100 + 5 free bets" как один оффер с двумя инструментами ([Wildz](https://intercom.help/wildz-help-center/en/articles/11892433-sports-welcome-bonus-100-match-up-to-100-5-free-bets)). Это ровно «одна промоакция, много компонентов, у каждого свой тип и свои условия».

**Регулятор оценивает весь оффер.** С 19 января 2026 года UKGC запрещает "the mixing of product types (for example, betting, bingo, casino and lotteries) within incentives" [смешивание типов продуктов внутри стимулов]. Он также ограничивает вейджер 10 разами ([UKGC](https://www.gamblingcommission.gov.uk/consultation-response/autumn-2023-consultation-proposed-changes-to-lccp-and-rts-socially/executive-summary-socially-responsible-incentives-consultation-response)). Вертикаль на уровне компонента делает проверку на смешение продуктов простой: попадают ли вертикали компонентов в больше чем один тип продукта UKGC? Текст UKGC не говорит, действует ли лимит 10x на компонент или на весь оффер. Для проекта это остаётся открытым вопросом.

**Офферы с выбором существуют.** Американские офферы, например "Bet $25, Get $50 in Bonus Bets or 200% Profit Boost", — это один оффер с альтернативными наградами ([Yahoo Sports](https://sports.yahoo.com/betting/promos/article/betparx-promo-code-yahoobonus-bet-25-get-50-in-bonus-bets-or-200-profit-boost-for-fridays-nba-cup-195500645.html)). Это подтверждает поле проекта `choice_group`.

**Решение: оставить компонентную модель.** Уверенность: Высокая. Остаётся один пробел. Типы продуктов UKGC не совпадают один к одному с вертикалями проекта: live-казино относится к casino, а место покера не указано (это уже открытый вопрос в [CLAUDE.md](../CLAUDE.md)).

## 43 типа смешивают четыре вопроса, а привязка к вертикалям вынуждает ошибаться

### Некоторые типы — не механики

Большинство из 43 типов — механики. Но несколько отвечают на один из трёх других вопросов. Когда один список смешивает оси, одна промоакция может подойти под два типа. Тогда парсер расходится с ground truth, даже если оба прочтения разумны.

| Тип | На какой вопрос он на самом деле отвечает | Источники | Какую проблему создаёт |
|---|---|---|---|
| `wager_free_reward` | Свойство награды (вейджер = 0) | "Wager-free" встречается у drops, VIP-бонусов и спинов ([Racing Post](https://www.racingpost.com/online-casino/articles/drops-and-wins-slots); [TheSpike.gg](https://www.thespike.gg/reviews/stake-com/vip-bonus)). Общее поле `is_wager_free` уже есть ([fields.ts](../packages/domain/src/fields.ts)). | Фриспины без вейджера подходят и под `free_spins`, и под `wager_free_reward`. |
| `deposit_match_spins` | Набор из двух компонентов | У спинов свой вейджер ([гайд аффилиата](https://intercom.help/promocodebonus/en/articles/16207572-marathonbet-bonus-code-welcome100-casino-package-terms-2026)). Собственное правило проекта G2 1.1 уже делит "100% up to £100 plus 50 spins" на два компонента ([component-boundaries.md](../docs/component-boundaries.md)). | Нарушает правило 4 («промоакция с одной механикой — это один компонент»). В GT не используется ни разу. |
| `event_promotion` | Тема | Событийные офферы собраны из других механик: free bets, розыгрышей, календарей ([Gambling Insider](https://www.gamblinginsider.com/news/27813/mecca-bingo-offering-free-christmas-bingo-to-gavins-and-staceys)). | Free bet на чемпионат мира подходит и под `event_promotion`, и под свою реальную механику. Оба прогона ставили его на карточки, где механика не указана. |
| `happy_hour` | Временное окно для другой механики | "Happy Hours" в GGPoker удваивают очки leaderboard; они меняют другую промоакцию ([Pokerfuse](https://pokerfuse.com/news/poker-room-news/212073-how-ggpoker-will-give-away-7500000-prizes-month-your/)). Hing et al. всё же указывают "happy hour" как спортивный тип (4%). | Коэффициенты, повышенные на один час, подходят и под `boosted_odds`, и под `happy_hour`. |
| `welcome_bonus` / `reload_bonus` / `high_roller_bonus` | Аудитория или порог для одного инструмента (deposit match) | SOFTSWISS выдаёт бонусы "on a player's Nth deposit" [на N-й депозит игрока] ([CasinoBeats](https://casinobeats.com/2021/07/30/softswiss-how-bonuses-are-keeping-players-in-the-game/)). В Stake "reload" значит VIP-бонус, выплачиваемый со временем, а не deposit match ([TheSpike.gg](https://www.thespike.gg/reviews/stake-com/vip-bonus)). | «Бонус с депозита» без указанной аудитории не подходит ни под один тип (см. спорные случаи). Проверка: Q16. |
| `freeroll` | Свойство входа (бесплатно) у турнира | "Freeroll" = турнир с бесплатным входом ([CardPlayer](https://www.cardplayer.com/poker-freerolls)). Бесплатные слот-турниры тоже существуют ([Casinos.com](https://www.casinos.com/guides/slots-tournaments-vs-drops-wins-which-are-easier-to-win)). | "Freeroll & buy-in tournaments" превращается в два компонента, и за этим следует привязка к покеру. Проверка: Q2. |

### Привязка к вертикалям противоречит практике индустрии

Схема разрешает все вертикали только для 15 кросс-вертикальных типов. Типы казино могут использовать только `casino`. Типы покера могут использовать только `poker` ([schema.ts](../packages/domain/src/schema.ts)). А индустрия запускает эти механики везде:

| Привязанный тип | Использование в индустрии вне своей вертикали | Карточки корпуса, которые он выталкивает в `other` или в неверную вертикаль |
|---|---|---|
| `prize_drops` (casino) | Live Drops & Wins от Pragmatic на рулетке, блэкджеке и баккара ([Gambling Insider](https://www.gamblinginsider.com/press/11691/pragmatic-play-levels-up-drops-wins-with-game-changing-1000000-monthly-prize-pool)); покерные cash drops ([DeucesCracked](https://www.deucescracked.com/poker/coinpoker-promotions)) | — |
| `jackpot_promo` (casino) | Джекпот-вечера в бинго ([OLBG](https://www.olbg.com/news/buzz-bingos-huge-215000-jackpot-night-confirmed-january-31st)) | "Increasing Blackjackpot … to Live Casino"; карточки SPORT JACKPOT / SPORTS JACKPOT |
| `mystery_reward` (casino) | Колесо и мини-игры со скретч-картами у Smartico — это инструменты лояльности для любого продукта ([European Gaming](https://europeangaming.eu/portal/latest-news/2022/03/07/110460/smartico-is-introducing-new-additions-to-its-gamification-solutions/)); ежедневные колёса за вход ([next.io](https://next.io/win/us/sweepstakes-casinos-with-the-best-daily-wheel-bonuses/)) | "Powerful Wheel" и другие колёса vbet.am (если присвоить им тип, придётся ставить `casino`); скретч-карта Mecca "Everyone's A Winner" (бинго) |
| `freeroll` (poker) | Турниры с бесплатным входом в других играх | VBET "Monthly Dice" (нарды): оба прогона дали `freeroll` + `poker`, потому что так требует схема |
| `rakeback` (poker) | Rakeback в казино Stake: "5% of the edge back on every casino bet" ([Stake help centre](https://intercom.help/stake-casino/en/articles/4793501-stake-vip-program-overview)) | — |

**Решение: открыть `prize_drops`, `jackpot_promo`, `mystery_reward` и `rakeback` для всех вертикалей.** Уверенность: Высокая по факту индустрии, Средняя по выбору дизайна. Проверка: Q3. Минимум 7 из 51 компонента `other` в GT появились отчасти из-за этих привязок, а не из-за неясного текста: три колеса, два спортивных джекпота, один live-джекпот и одна скретч-карта в бинго. Автор черновика тоже это заметил: "Jackpot types are casino-only, so bingo and sports jackpots fall to other" ([PROVENANCE](../fixtures/PROVENANCE.md)).

### Недостающие типы и поля

Индустрия называет три механики, для которых сегодня нет чистого места.

| Недостающая механика | Источники в индустрии | Затронутые карточки корпуса | Предложение |
|---|---|---|---|
| **Bet-and-get**: квалифицирующая ставка приносит награду при любом результате ("Bet £10 get £30", "first bet refunded win or lose") | Правила ASA о квалифицирующих ставках ([ASA](https://www.asa.org.uk/advice-online/gambling-betting-and-gaming-free-bets-and-bonuses.html)); "Bet $5, win $200" с выплатой bonus bets ([Action Network](https://www.actionnetwork.com/education/what-does-each-sportsbook-bonus-mean)). Автор черновика уже отметил: "No type for 'first bet doubled win or lose'" ([PROVENANCE](../fixtures/PROVENANCE.md)). | adjarabet Turbo Start; daznbet "1er pari remboursé… gagné ou perdu" (обе в GT `cashback` с basis stake) | Новый тип `bet_and_get`. Проверка: Q6. |
| **Бесплатный predictor (игра-прогноз)** | Sky Bet "Super 6" и bet365 "6 Scores Challenge" ([Goal.com](https://www.goal.com/en-gb/betting/sky-super-6/blt76b59ae3dc196324)); "prediction games" у Optimove ([Optimove](https://www.optimove.com/solutions/igaming/gamification)); у Hing et al. "predict the outcome of a match". Британский закон считает участие на основе навыка призовым конкурсом, а не розыгрышем ([Irwin Mitchell](https://prodvercel.irwinmitchell.com/business/licensing/betting-gaming/prize-draws)). | vbet.am "20,000,000 ֏ Freebet \| Predictor \| Euro Cups Challenge"; EventBook | Новый кросс-вертикальный тип `predictor_game`. Проверка: Q5. |
| **Особый расчёт без возврата**: ставка считается выигравшей при указанном событии в матче (Super Sub, Sub-On, "if his substitute scores, your bet wins") | Paddy Power "Super Sub": ставка переходит на игрока, вышедшего на замену ([Gambling Insider](https://www.gamblinginsider.com/magazine/854/paddy-powers-super-sub-changing-the-game)) | vbet.com / vbet.am Sub-On (GT `other`); daznbet "Assurance Buteur" (GT `money_back_special`, с пометкой "debatable: nothing is refunded") | Расширить и переименовать `money_back_special` (см. таблицу типов). Проверка: Q8. |

Профессионалы также используют несколько свойств, которых нет в схеме. Это поля, а не типы: **источник финансирования** (оператор или сеть провайдера; новый сезон Drops & Wins — не собственная инициатива конкурента, и это важно для ночных алертов) ([Racing Post](https://www.racingpost.com/online-casino/articles/drops-and-wins-slots)); **формы награды**, такие как турнирные билеты, очки лояльности и ограниченная валюта (GGPoker "Cash Game Dollars") ([Pokerfuse](https://pokerfuse.com/news/poker-room-news/212073-how-ggpoker-will-give-away-7500000-prizes-month-your/)); **возврат ставки да/нет** у free bets ([Action Network](https://www.actionnetwork.com/education/what-does-each-sportsbook-bonus-mean)); **временное окно**; **бесплатный вход**; и **канал получения** (онлайн или клуб, для клубных ваучеров Mecca и Buzz) ([OLBG](https://www.olbg.com/news/buzz-bingo-launch-215000-one-night-jackpot-event)). Связь с проигрышем и повторяемость важны для комплаенса. Швеция разрешает бонус только при первой игре игрока ([решение Spelinspektionen](https://www2.spelinspektionen.se/globalassets/dokument/ovriga-dokument/domar/linkoping-fr-11116-20-dom-2021-09-21.pdf)), а Нидерланды запрещают "any bonus that is in any way linked to a loss" [любой бонус, хоть как-то связанный с проигрышем] ([SBC News](https://sbcnews.co.uk/europe/2024/02/02/ksa-doubles-down-on-loss-based-cashback-bonus-restrictions/)).

## Решение по каждому типу: оставить 27, открыть 4, переименовать 4, объединить 2, убрать 6, добавить 2

«Не подтверждено» значит, что это исследование не нашло в индустрии источника ни за, ни против типа. Это не довод против типа.

### Кросс-вертикальные (15)

| # | Тип | Названия в индустрии | Решение | Причина | Проверка |
|---|---|---|---|---|---|
| 1 | welcome_bonus | sign-up bonus, deposit match, first deposit bonus | Оставить. Определить строго как «deposit match для новых клиентов». | Совпадает с "Sign-Up Bonus" у SOFTSWISS и "Deposit Bonus" у Altenar. Welcome-офферы типа bet-and-get уходят в новый тип. | Q16 |
| 2 | no_deposit_bonus | no-deposit bonus, sign-up bonus | Оставить | Называют SOFTSWISS и Atlaslive. | — |
| 3 | reload_bonus | reload, recurring deposit bonus | Оставить | Значение зависит от сегмента (Stake: VIP-выплата со временем). | Q16 |
| 4 | cashback | cashback, lossback, casino insurance | Оставить. **Сузить** до доли проигрышей или ставок за период. | SOFTSWISS и Altenar определяют его как возврат проигрышей. «Первая ставка возвращается при выигрыше или проигрыше» — это не cashback в языке вендоров; перенести в `bet_and_get`. | Q6 |
| 5 | refer_a_friend | refer-a-friend, tell a friend, referral | Оставить. Партнёрские программы остаются вне рамок. | Track360 отделяет реферальную программу для игроков от B2B-аффилиатов. Крипто-схемы «комиссии для игроков» — это гибрид. | Q11 |
| 6 | loyalty_vip | VIP, rewards, comp points, level-up bonus, points shop | Оставить | Охватывает уровни, магазины и еженедельные бусты ([Smartico](https://europeangaming.eu/portal/latest-news/2022/03/07/110460/smartico-is-introducing-new-additions-to-its-gamification-solutions/)). | — |
| 7 | leaderboard | leaderboard, race, rake race, wager race | Объединить **с `tournament`** | Fast Track и Optimove считают leaderboard *отображением* рейтинга турнира. "Race" — синоним. Нынешнее разделение зависит от слова "entry", которое не определено ни в одном документе. Smartico указывает их отдельно. | Q1 |
| 8 | tournament | slot tournament, poker tournament, series | Объединить **(как выше)**, с `scoring_mechanic`, `entry_cost` и новым полем бесплатного входа | См. строку 7. | Q1 |
| 9 | prize_draw | prize draw, raffle, free draw | Оставить. Определить как «случайный выбор из пула участников в заданное время». | Британский юридический смысл ([Irwin Mitchell](https://prodvercel.irwinmitchell.com/business/licensing/betting-gaming/prize-draws)). Колёса и predictor исключены. | — |
| 10 | missions_challenges | missions, quests, challenges, achievements | Оставить | Совпадает с Optimove, Smartico и миссиями GGPoker "Honeymoon". | — |
| 11 | calendar_promo | advent calendar, daily calendar | Оставить | "Sports and seasonal calendars" у Optimove. | — |
| 12 | payment_method_bonus | crypto / e-wallet bonus | Оставить (не подтверждено) | Не исследовалось. | Q19 |
| 13 | happy_hour | happy hour, power hour | Превратить **в поле `time_window`** | Меняет другую механику (GGPoker). | Q17 |
| 14 | birthday_bonus | birthday bonus | Оставить | Называет SOFTSWISS. | — |
| 15 | event_promotion | event bonus, seasonal promo | Превратить **в тематическое поле `linked_event`** | Тема, а не механика. SOFTSWISS относит "Events bonuses" к Wager Bonus. В GT не используется ни разу. | Q17 |

### Sportsbook (11)

| # | Тип | Названия в индустрии | Решение | Причина | Проверка |
|---|---|---|---|---|---|
| 16 | boosted_odds | odds boost, price boost, supercharge, power price, super boost | Оставить | Цена, заданная оператором, на названный исход ([Newsday/bet365](https://www.newsday.co.zw/news/article/200051129/bet365-promotions-explained-acca-boost-early-payout-everything-you-need-to-know)). | — |
| 17 | acca_boost | acca boost, Comboboost, Multiple Bonus, parlay boost, express bonus | Оставить | SOFTSWISS, Altenar. Включить сюда "Express Bet of the Day" (готовый экспресс с бонусом). | — |
| 18 | acca_insurance | acca insurance, parlay insurance, Acca Edge | Оставить. Также охватывает страховку bet builder (поле scope). | Платит, когда проигрывает одна нога ([TNT Sports](https://www.tntsports.co.uk/betting/guide/acca-insurance/)). | — |
| 19 | risk_free_bet | no sweat, first bet insurance, second chance, first bet on the house | Переименовать **в `first_bet_refund`** | Формулировка "risk-free" запрещена или не рекомендуется в британской рекламе ([ASA](https://www.asa.org.uk/advice-online/gambling-betting-and-gaming-free-bets-and-bonuses.html)), и её убрал американский кодекс AGA ([CDC Gaming](https://cdcgaming.com/aga-bans-risk-free-wording-from-sportsbook-ads/)). Altenar использует ту же метку для противоположной механики. | Q7 |
| 20 | money_back_special | bore draw refund, sub insurance, Super Sub, Sub-On | Переименовать **и расширить** до `insurance_special`: возврат *или* расчёт как выигрыша при указанном событии в матче, кроме преимущества в счёте (это `early_payout`) | [bettingexpert](https://www.bettingexpert.com/bookmakers/bore-draw); [Gambling Insider](https://www.gamblinginsider.com/magazine/854/paddy-powers-super-sub-changing-the-game). Описание в парсере уже расширено ([descriptions.ts](../packages/parser/src/descriptions.ts)). | Q8 |
| 21 | early_payout | Early Payout, 2-Up | Оставить | bet365, Paddy Power. | — |
| 22 | bet_builder_boost | bet builder boost, SGP boost | Оставить | *Страховка* bet builder уходит в `acca_insurance`. | — |
| 23 | live_bet_bonus | — | Оставить (не подтверждено) | Название в индустрии не найдено. Может пересекаться с `insurance_special`. | Q19 |
| 24 | best_odds_guaranteed | BOG | Оставить | Стандарт в британских скачках. | — |
| 25 | free_bet_club | free bet club, Sky Bet Club | Оставить | У Goal.com есть страница "best free bet clubs". | — |
| 26 | profit_boost_token | profit boost (token) | Оставить | Хранится у клиента и применяется к ставке, которую он выбирает ([Caesars](https://www.caesars.com/sportsbook-and-casino/ma/betting/profit-boost/)). | — |
| new | **bet_and_get** | bet X get Y, first bet matched | Добавить | См. таблицу недостающих типов. | Q6 |
| new | **predictor_game** (кросс-вертикальный) | Super 6, predictor, score challenge | Добавить | См. таблицу недостающих типов. | Q5 |

### Казино и live-казино (12)

| # | Тип | Названия в индустрии | Решение | Причина | Проверка |
|---|---|---|---|---|---|
| 27 | free_spins | free spins, bonus spins, extra spins | Оставить | Самая частая награда в казино. | — |
| 28 | deposit_match_spins | "100% + 200 FS" | Убрать **(два компонента)** | См. таблицу осей. | Q17 |
| 29 | wager_free_reward | wager-free, no wagering, cash spins | Убрать **(использовать поле `is_wager_free`)** | См. таблицу осей. | Q17 |
| 30 | featured_game | game of the week | Оставить | — | — |
| 31 | prize_drops | prize drops, cash drops, random drops | Оставить, **открыть для всех вертикалей** | Live drops у Pragmatic; покерные cash drops. | Q3 |
| 32 | jackpot_promo | must-drop jackpot, daily jackpot, mystery jackpot | Оставить, **открыть для всех вертикалей**. Это промоакция, только если она ограничена по времени или даёт дополнительную ценность. | Многие джекпоты — функции игры ([European Gaming/Red Tiger](https://europeangaming.eu/portal/press-releases/2019/10/01/55369/red-tiger-launches-hourly-jackpots/)). "Mystery jackpot" относится сюда, а не к `mystery_reward` ([каталог EGT](https://www.egt-bg.ro/images/egt-catalogue-2022.pdf)). | Q3, Q9 |
| 33 | mystery_reward | spin the wheel, loyalty wheel, mystery box, scratch mini-game, Bonus Crab, lootbox | Оставить, **открыть для всех вертикалей** | Один игрок запускает случайный приз для себя. Это не розыгрыш ([CasinoBeats](https://casinobeats.com/2022/02/01/yuval-mechoullam-gamification-quite-literally-a-game-changer/)). | Q3 |
| 34 | bonus_buy_offer | feature-buy discount | Оставить (не исследовалось) | — | — |
| 35 | high_roller_bonus | high roller bonus | Оставить (не подтверждено) | Может стать порогом для deposit match. | Q16 |
| 36 | free_play | free play | Оставить (не подтверждено) | Пенсильвания попросила операторов отказаться от формулировки "free play" ([SBC Americas](https://sbcamericas.com/2023/03/15/pgcb-free-bets-pa-sports-betting-marketing/)). | Q19 |
| 37 | game_show_promo | — | Убрать: **использовать общие типы с вертикалью `live_casino`** | Live-промоакции — в основном общие механики на live-играх ([Action Network](https://www.actionnetwork.com/news/get-10-casino-cashback-on-live-dealer-games-at-bet365-casino-in-october)). | Q20 |
| 38 | live_table_promo | lucky cards, blackjack hand bonus | Сузить **до `live_hand_bonus`**: платит за указанную руку или исход | "Lucky New Year Cards" у theScore ([theScore help](https://thescorebethelp.zendesk.com/hc/en-us/articles/33156257163277-Lucky-New-Year-Cards)). Live cashback и live leaderboard используют общие типы. | Q20 |

### Покер и бинго (5)

| # | Тип | Названия в индустрии | Решение | Причина | Проверка |
|---|---|---|---|---|---|
| 39 | rakeback | rakeback, rewards programme | Оставить, **открыть для всех вертикалей** | Rakeback в казино Stake. | Q3 |
| 40 | freeroll | freeroll | Убрать **и перенести в `tournament`** с полем бесплатного входа | См. таблицу осей. | Q2 |
| 41 | bad_beat_jackpot | bad beat jackpot | Переименовать **и расширить** до `poker_hand_jackpot`: bad beat, high hand, aces cracked, на весь стол | PokerNews указывает их как одно семейство ([PokerNews](https://www.pokernews.com/strategy/casino-poker-for-beginners-high-hand-bonus-bad-beat-jackpot-21976.htm)). Splash pots и cash drops уходят в `prize_drops` (poker). | Q19 |
| 42 | free_bingo_tickets | free tickets, free room | Оставить. Бесплатная комната относится сюда. | Награда — бесплатная игра ([OLBG](https://www.olbg.com/news/bingo-britain-launches-50-free-tickets-offer-30-days-free-bingo)). | — |
| 43 | bingo_room_promo | 1p tickets, buy-one-get-one-free, guaranteed game, jackpot night | Оставить. Определение: оператор меняет условия комнаты или игры. Постоянный прогрессивный джекпот — не промоакция. | [OLBG](https://www.olbg.com/news/bingo-promotions-week-1p-tickets-bogof-sales-and-1000-jackpots-across-top-sites) | Q9 |

**Список вертикалей.** Для нард и игр в кости вертикали нет. Автор черновика отметил: "no vertical exists for skill games" ([PROVENANCE](../fixtures/PROVENANCE.md)). `multi` значит «относится больше чем к одному продукту и не говорит, к какому». Нарды — это один продукт, и страница его называет, поэтому `multi` тоже неверно. Проверка: Q18.

## Спорные случаи: ground truth в основном верен, с явными исключениями

Текст страницы взят из `raw_text` в GT. Переводы с армянского даны в квадратных скобках. Список случаев взят из [s03-expert-review.md](../docs/s03-expert-review.md) плюс все остальные расхождения по 31 фикстуре.

### Скудные карточки: `other` или названный тип

Большинство таких случаев решает правило проекта. Чтобы присвоить тип, на странице должны быть слова, которые называют механику. Практика индустрии говорит нам, *действительно ли данное слово называет механику*.

| Карточка (фикстура) | Что написано на странице | GT | S3 | OP | Кто прав | Уверенность | Проверка |
|---|---|---|---|---|---|---|---|
| Toto Լիգա (страница totogaming + endpoint) | "Play, collect points, get prizes." | `other` | `leaderboard` | страница `leaderboard`, endpoint `other` | **GT.** "Collect points, get prizes" описывает и магазин очков лояльности ([Smartico](https://europeangaming.eu/portal/latest-news/2022/03/07/110460/smartico-is-introducing-new-additions-to-its-gamification-solutions/)). Рейтинг не указан. Ни один источник не определяет "league" как термин промоакций. | Средняя | Q13 |
| JAQKpot! (stake.com) | "Spin to win! … a brand-new format on Stake Poker", выигрыш до $1,000,000 | `other` (poker) | `other` | `tournament` | **GT / S3.** "Spin to win" вместе с огромным главным призом совпадает с форматами со случайным множителем, такими как Spin & Go. Профессионалы считают их *игровым форматом*, а не промоакцией ([PokerNews](https://www.pokernews.com/strategy/spin-and-go-poker-36231.htm)). Возможно, это вообще не промоакция. | Средняя | Q14 |
| «Powerful Wheel» (vbet.am, только заголовок) | только заголовок | `other` (multi) | `other` | `mystery_reward` (casino) | **OP по типу, по вертикали — никто.** В языке индустрии "wheel" называет механику. Привязка к казино вынудила поставить `casino`, хотя на карточке ничего не сказано о казино. После снятия привязки: `mystery_reward`, `multi`. | Средняя | Q3, Q4 |
| 20,000,000 ֏ Freebet \| Predictor \| Euro Cups Challenge (vbet.am) | только заголовок | `other` (sports) | `other` (multi) | `event_promotion` | **Пока GT.** "Predictor" называет реальную механику, у которой нет типа. `event_promotion` — это тема. После добавления `predictor_game`: `predictor_game` (sports), `prize_pool` 20,000,000, `payout_form` free_bet. | Средняя | Q5 |
| Increasing Blackjackpot from BetConstruct to Live Casino (vbet.com) | только заголовок | `other` (live_casino) | `other` | `live_table_promo` | **GT.** Заголовок называет растущий джекпот, а не награду за руку. После снятия привязки: `jackpot_promo` (live_casino), если джекпот провайдера вообще считается промоакцией. | Средняя | Q3, Q15 |
| Express Cashback \| Bonus (totogaming) | "Sport / Express Cashback \| Bonus / Choose: Bonus or Cashback?" | один `other` | `cashback` + `other`, choice A | `cashback` + `acca_boost`, choice A | **S3.** Карточка предлагает выбор между двумя названными наградами, а это совпадает с отраслевым оффером «X или Y». "Cashback" назван. Чтобы прочитать "Bonus" как acca boost, нужно СНГ-значение "express bonus", а страница его не указывает. | Средняя | Q12 |
| Կապիտան Սփին / Captain Spin (endpoint totogaming) | "go after hidden treasures, … try to win millions" | `other` | `event_promotion` | `other` | **GT / OP.** Название кампании без механики. `event_promotion` — это тема. | Высокая | — |
| Բոնուս դեպոզիտից / Bonus from deposit (страница totogaming + endpoint) | "Casino / Bonus from deposit / Join, play and win..." | `other` | `reload_bonus` | `other` | **GT / OP.** Страница предложения с тем же названием — это welcome-бонус на *первый* депозит, поэтому `reload_bonus` неверно. Карточка называет deposit match, но не аудиторию. Если по Q16 появится один тип deposit match, карточка получит этот тип (casino). | Высокая (S3 ошибается) | Q16 |
| Mercedes-Benz GLS 450, other wins + new in Magic Box (vbet.am) | только заголовок | `other` | `prize_draw` | `other` | **GT / OP.** Автомобиль — типичный приз розыгрыша, но розыгрыш не указан. "Magic Box" указывает на mystery box. | Средняя | — |
| PROFIT BOOSTER (vbet.com) | только заголовок | `profit_boost_token` | `other` | `profit_boost_token` | **GT / OP.** В американском языке "profit boost" называет механику ([Caesars](https://www.caesars.com/sportsbook-and-casino/ma/betting/profit-boost/)). | Средняя | — |
| «Khaghaton» random wins promotion (vbet.am) | только заголовок | `prize_drops` | `other` | `prize_drops` | **GT / OP.** "Random wins" — это прямой смысл prize drop. | Средняя | — |
| Stake Showdown (stake.com) | "Get in from as little as $0.50 or buy your seat directly for $1,000" | `tournament` | `other` | `tournament` | **GT / OP.** "Buy your seat" и вход через сателлит — это язык турниров ([Replay Poker](https://www.replaypoker.com/blog/?p=876)). | Высокая | — |

### Призовые колёса

| Карточка (endpoint vbet.am) | GT | S3 | OP | Кто прав | Проверка |
|---|---|---|---|---|---|
| «Spin Gifts» «Random Wins Wheel» promotion | `free_spins` (casino) | `other` | `mystery_reward` (casino) | **OP по типу.** Заголовок называет колесо. Спины — скорее всего *форма награды* этого колеса. Evolution также продаёт инструмент под названием "Spin Gifts" ([LCB](https://lcb.org/bonuses/evolution-gaming), источник-аффилиат), поэтому одно название неясно. GT должен стать `mystery_reward`; вертикаль `multi` после снятия привязки. Карточка vbet.com только с "SPIN GIFTS" остаётся `free_spins`. | Q4 |
| «Autumn Legends» slot tournaments + random wins wheel + daily wins promotions | `tournament` (casino) + `other` + `other` | `tournament` + `prize_drops` (2 компонента) | `tournament` + `mystery_reward` + `other` | **OP.** Три названные части дают три компонента, поэтому объединение у S3 неверно. Колесо → `mystery_reward`. "Daily wins promotions" не называет механику → `other`. | Q4 |
| «Drops and Wins» daily tournaments + «Random Wins Wheel» promotions every week | `tournament` (multi) + `other` | `tournament` (casino) + `prize_drops` | `tournament` (multi) + `mystery_reward` | **OP.** Заголовок называет турниры и колесо, а не drops. | Q4 |

### "Freeroll & buy-in tournaments": один компонент, а не два

| Карточка | GT | S3 | OP | Кто прав | Проверка |
|---|---|---|---|---|---|
| Список vbet.com: "€30,000 \| MONTHLY DICE \| FREEROLL & BUY-IN TOURNAMENTS" | один `tournament` (casino) | `freeroll` (poker) + `tournament` | `freeroll` (poker) + `tournament` (multi) | **GT по количеству.** Это одна месячная серия с бесплатными и платными событиями. Это соответствует правилу G2 2.5 ("scheduled events inside one series are not components unless each is claimable alone"). Покерные СМИ тоже описывают серию как одно расписание с одной гарантией ([PokerNews](https://www.pokernews.com/news/2020/09/overlay-alert-ggsop-million-2m-gtd-38024.htm)). Вертикаль `poker` у прогонов неверна: игра — нарды. | Q2, Q18 |
| Endpoint vbet.am: та же промоакция на армянском | один `tournament` (casino) | `freeroll` + `tournament` | `freeroll` + `tournament` | То же. | Q2, Q18 |
| Страница предложения vbet.com: та же промоакция, полный текст | один `tournament` (casino) | один `tournament` (multi) | один `tournament` (multi) | **Все согласны на один компонент.** Отличается только вертикаль. Парсер непоследователен на разных версиях одной и той же промоакции. | Q18 |

### "Drops & Wins": следовать тексту страницы

Drops & Wins от Pragmatic Play всегда состоит из двух частей: случайные prize drops и турниры с leaderboard ([Racing Post](https://www.racingpost.com/online-casino/articles/drops-and-wins-slots)). Но правило проекта по-прежнему говорит, что считаются только слова на странице.

| Карточка | GT | S3 | OP | Кто прав | Проверка |
|---|---|---|---|---|---|
| Mecca: "TOURNAMENT / £25 million / … Random Weekly Wheel Drops … Drops & Wins" | `prize_drops` + `tournament` | только `prize_drops` | только `prize_drops`, prize_pool 25,000,000 | **GT.** Сама страница пишет "TOURNAMENT", и практика индустрии подтверждает две части. Кроме того, OP поместил общие £25 million в один компонент, а это нарушает правило об общих суммах. | — |
| vbet.com: "DROPS & WINS" (только заголовок) | `prize_drops` | `other` | `prize_drops` | **GT / OP** по правилу слов на странице. "Wins" не называет механику. Профессионал знал бы, что турнирная часть существует, но использовать это знание — решение политики. | Q10 |

### Промоакция ли это вообще?

Полезный тест взят из покера: **добавляет ли оператор ценность или меняет условия вне обычной игры?** Если да, это промоакция. Если нет, это продукт ([PokerNews](https://www.pokernews.com/strategy/casino-poker-for-beginners-high-hand-bonus-bad-beat-jackpot-21976.htm)).

| Карточка (фикстура) | Что написано на странице | GT | S3 | OP | Кто прав | Проверка |
|---|---|---|---|---|---|---|
| Premiere Jackpots (Mecca) | "Games played as part of the regular bingo schedule… Accumulated stakes determine final value." | исключено | `bingo_room_promo` | `bingo_room_promo` | **GT.** Постоянный джекпот из ставок игроков — часть продукта. | Q9 |
| Jackpot Session (Mecca) | "Join us every evening after 9pm for our brand-new Jackpot Session" | исключено | `other` | `bingo_room_promo` | **GT, слабо.** Новый слот в обычном расписании, без указанной дополнительной ценности. Сессии по времени могут быть промоакциями комнаты, так что это пограничный случай. | Q9 |
| National Bingo Game (Mecca) | "From Thursday 12th February, the National Game jackpot is going up to … £250,000" | исключено | `bingo_room_promo` | `bingo_room_promo` | **Оба прогона.** Датированное увеличение призовых денег — это событие, как джекпот-вечера Buzz Bingo ([OLBG](https://www.olbg.com/news/buzz-bingos-huge-215000-jackpot-night-confirmed-january-31st)). **GT нужно изменить.** | Q9 |
| Mecca Max Promise | бесплатный пакет из 24 билетов, если вы не можете использовать доску Max | исключено | `free_bingo_tickets` | `free_bingo_tickets` | **GT.** Это гарантия сервиса с компенсацией. Она не стимулирует игру. | Q9 |
| 2 Drinks For £7.50 (Mecca) | оффер на напитки | исключено | `other` | нет в списке | **GT / OP.** Это не гемблинг-оффер. | — |
| EventBook \| New predictor game at VBET | только заголовок | исключено (оба сайта) | нет в списке | `other` (vbet.am) | **Открыто.** Бесплатные predictor с призами указывают как офферы для существующих клиентов ([Goal.com](https://www.goal.com/en-gb/betting/euro-2024-existing-customer-offers/blt05f66a760c63a01d)). Если EventBook даёт призы, это промоакция (`predictor_game`). Один заголовок выглядит как запуск продукта. | Q5 |
| 15% Commission for your referrals to VBET! | только заголовок | исключено (аффилиат) | нет в списке | `refer_a_friend` | **GT, до проверки.** Процентная комиссия — это модель аффилиатов. Но некоторые крипто-сайты платят *игрокам* комиссию за рефералов ([European Gaming/BetFury](https://europeangaming.eu/portal/latest-news/2023/10/04/144427/the-best-on-the-market-betfury-gives-1500-for-each-invited-friend/)). OP также нарушил собственное правило, которое относит "affiliate programmes" к не-промоакциям. | Q11 |
| Sub-On (vbet.com, vbet.am) | "New in sports" / "New feature at VBET" | оставлено как `other` (оба) | убрано на vbet.am | оставлено на vbet.com, убрано на vbet.am | **GT.** Sub-On — это механика Super Sub: бесплатное улучшение расчёта ставки, как Early Payout, который таксономия уже учитывает. После переименования: `insurance_special` (sports). Правилу черновика, которое исключает «функции продукта», нужна одна строка, чтобы это сказать. | Q8 |

### Другие расхождения по типам

| Карточка | GT | S3 | OP | Кто прав | Проверка |
|---|---|---|---|---|---|
| Turbo Start (предложение adjarabet): "first eligible bet… freebets – 100% of the bet"; "100% Cashback in the form of a Freebet" | `cashback` (basis stake) | `risk_free_bet` | `cashback` | **Не S3.** Возврат первой ставки требует, чтобы ставка *проиграла*, а страница не указывает условие проигрыша. Страница всё же пишет "Cashback", поэтому GT сегодня можно защитить. В терминах индустрии это bet-and-get. После добавления `bet_and_get` туда перейдут и эта карточка, и первая ставка daznbet "won or lost". | Q6 |
| Assurance Buteur (daznbet): "If his substitute scores, your bet wins!" | `money_back_special` | то же | то же | **Все согласны.** Ничего не возвращается. Это особый расчёт типа Super Sub. Переименование в `insurance_special` снимает сомнение. | Q8 |
| Multiple Insurance (vbet.com) | `acca_insurance` | то же | то же | **Все согласны по типу.** В индустрии это значит «проиграла одна нога». Второй проход ИИ отметил, что этот оффер, возможно, платит, когда проигрывают *все* исходы; это было бы необычно. | Q12 |
| €5,000,000 Global Lucky Rush Leaderboard Tournament (vbet.com) | один `leaderboard` | `leaderboard` + `tournament` | один `leaderboard` | **GT / OP.** В языке вендоров "leaderboard tournament" — это одно целое ([Optimove](https://www.optimove.com/resources/learning-center/gamification-in-igaming)). Этот случай поддерживает объединение из Q1. | Q1 |
| Big League (adjarabet): миссии дают билеты на розыгрыш; ежедневное колесо | 2 leaderboard, 2 розыгрыша, 1 колесо | добавляет 2 `missions_challenges`, теряет колесо | те же типы, другой порядок | **GT.** Правило G2 2.6 считает миссии, которые дают только билеты на розыгрыш, условиями. S3 также потерял указанное колесо. У OP отличается только порядок, а позиционный скорер считает это ошибками типа ([score.ts](../scripts/eval/score.ts)). | — |

**Итоговая таблица спорных случаев** (строки выше, каждая карточка учтена один раз):

| Результат | Случаи |
|---|---|
| Прав GT (один или вместе с одним прогоном) | Toto League, JAQKpot, Blackjackpot (сегодня), Captain Spin, Bonus from deposit, Mercedes Magic Box, PROFIT BOOSTER, Khaghaton, Stake Showdown, Monthly Dice ×3 (количество), Mecca Drops & Wins, vbet.com Drops & Wins, Premiere Jackpots, Jackpot Session, Max Promise, Drinks, Sub-On, Turbo Start (сегодня), Lucky Rush, Big League |
| OP прав против GT | четыре колеса (только тип; вертикаль ждёт Q3) |
| Оба прогона правы против GT | National Bingo Game |
| S3 прав против GT | Express Cashback \| Bonus |
| Открыто до ответа эксперта | EventBook, 15% commission, вертикаль Monthly Dice, Predictor (ждёт новый тип) |

Закономерность ясна. **Оставшиеся ошибки OP в основном возникают, когда он выводит тип из одного наводящего слова** ("league", "format", "event", "express"), которое в языке индустрии не определяет механику. "Wheel" — исключение: оно действительно называет механику. **Ошибки S3 идут в обе стороны.** Он выводит типы из отдельных слов, и при этом возвращает `other` для шести карточек, чьи заголовки действительно называют механику.

## Изменения ground truth по порядку

**Изменить сейчас** (изменение таксономии не нужно):

| Фикстура | Запись | Изменение | Основание | Проверка |
|---|---|---|---|---|
| totogaming.am-2026-11-13 (и endpoint -14, если там есть эта карточка) | Express Cashback \| Bonus | один `other` → `cashback` (sports, choice_group A) + `other` "Բոնուս" (choice_group A) | структура выбора; "Cashback" назван | Q12 |
| meccabingo.com-2026-11-13 | National Bingo Game | исключено → `bingo_room_promo` (bingo) | датированное увеличение джекпота | Q9 |
| meccabingo.com-2026-11-13 | Lucky Rush | добавить `prize_pool` 5000000 | "Jump into the £5M prize pool"; совпадает с Lucky Rush на vbet.com и с правилом заголовочной суммы в [rules.ts](../packages/parser/src/rules.ts) | — |
| vbet.am-2026-11-14, vbet.com-2026-11-13 и его страница предложения | Турнирный компонент Non-Stop Drops | `casino` → `multi`, если только текст страницы не говорит "slot" | Правило PROVENANCE: "only slot tournaments get `casino`"; турнир «Drops and Wins» на vbet.am уже `multi` | — (владелец проверяет текст страницы) |

**Изменить после решений по таксономии:**

| Решение | Затронутые записи GT |
|---|---|
| Открыть `mystery_reward` для всех вертикалей (Q3, Q4) | vbet.am Powerful Wheel, колесо Autumn Legends, колесо Drops and Wins → `mystery_reward` (multi); «Spin Gifts» «Random Wins Wheel» `free_spins` → `mystery_reward`; скретч-карта Mecca "Everyone's A Winner" → `mystery_reward` (bingo) |
| Открыть `jackpot_promo` (Q3, Q15) | Increasing Blackjackpot → `jackpot_promo` (live_casino); SPORT JACKPOT / SPORTS JACKPOT → `jackpot_promo` (sports), если они считаются промоакциями (Q9) |
| Добавить `predictor_game` (Q5) | vbet.am Freebet \| Predictor \| Euro Cups Challenge; EventBook на обоих сайтах, если призы подтвердятся |
| Добавить `bet_and_get` (Q6) | adjarabet Turbo Start; первая ставка daznbet "gagné ou perdu" |
| Расширить `money_back_special` → `insurance_special` (Q8) | vbet.com и vbet.am Sub-On `other` → `insurance_special` (sports); daznbet Assurance Buteur переименовывается |
| Freeroll в tournament; вертикаль для нард (Q2, Q18) | Monthly Dice ×3: добавить поле бесплатного входа; поставить согласованную вертикаль |
| Объединить leaderboard и tournament (Q1) | все 9 компонентов `leaderboard` и 28 компонентов `tournament` становятся одним типом; вопрос о разделении Lucky Rush исчезает |
| Убрать `deposit_match_spins`, `wager_free_reward`, `event_promotion`, `happy_hour`, `game_show_promo` (Q17, Q20) | нет (GT их не использует) |

**Записать как правила** (внутренняя работа, эксперт не нужен). В заметках найдены решения GT, которые не записаны как правила. Поэтому прогон может быть «неправ» на одном сайте и «прав» на другом при одинаковом тексте: `recurrence` против `settlement_period` для "daily/weekly cashback"; заголовок против тизера в `unclassified_wording`; и `payout_form: bonus` у одних welcome-бонусов, но не у других ([PROVENANCE](../fixtures/PROVENANCE.md)). Кроме того, тип `other` сегодня не может хранить заголовочный призовой фонд ([schema.ts](../packages/domain/src/schema.ts)).

## Вывод

Многие «ошибки типа» у парсера — это **ошибки таксономии, а не модели**. Порог точности типов — 95%. OP достиг 90.8%, S3 — 89.1% ([PROGRESS.md](../PROGRESS.md)). Из 51 компонента `other` в GT (31% от 164) около десятка находятся там потому, что тип привязан не к той вертикали, у механики нет типа (predictor, особый расчёт) или список смешивает оси. Если сначала исправить таксономию, а затем заново подготовить эти записи, GT и парсер должны прийти к одинаковым ответам без снижения каких-либо порогов. Если настраивать промпты под нынешний список, парсер научится обходить привязки, которые профессионалы не признали бы. Два промаха OP — это тоже только разница в порядке, которую позиционный скорер считает ошибками типа; о таксономии они ничего не говорят.

Главное противоречие — это вопрос политики. Профессионалы классифицируют с помощью знаний, которых нет на странице: у Drops & Wins всегда есть турнирная часть, форматы Spin & Go — это продукты, а "express bonus" на рынках СНГ значит acca boost. Правило проекта против домыслов справедливо запрещает это для *значений полей*. Менее ясно, должно ли оно запрещать распознавать **известную сетевую кампанию или известный игровой формат**. Короткий список таких узнаваемых названий с источниками, который ведётся так же, как свод правил комплаенса, позволил бы системе действовать как профессионал. При этом каждая классификация по-прежнему вела бы к источнику. Это решение принимает владелец после того, как профессионалы ответят на Q10 и Q14.

## Вопросы для профессионалов

1. **Leaderboard или tournament.** Должны ли это быть один тип («соревнование с рейтингом») с полями очков и входа? Или два типа, разделённые так: «рейтинг обычной игры» (races, слот-турниры) против «структурированного события со своим входом и форматом» (турниры по покеру или нардам)? Является ли «слот-турнир» leaderboard?
2. **Freeroll.** Freeroll — это свойство бесплатного входа у турнира или отдельный тип? Используется ли это слово вне покера (нарды, слоты)?
3. **Привязка к вертикалям.** Нужно ли разрешить колёса и mystery-призы, prize drops, джекпоты и rakeback во всех вертикалях (live-казино, бинго, спорт, покер)?
4. **Колёса.** Достаточно ли заголовка только со словом «колесо» (например "Powerful Wheel"), чтобы считать это промоакцией с колесом или mystery-призом? Для "«Spin Gifts» «Random Wins Wheel»" механика — это колесо (а спины — приз) или фриспины?
5. **Predictor.** Являются ли бесплатные игры-прогнозы (в стиле Super 6; "Predictor | Euro Cups Challenge"; VBET EventBook) промоакциями? Нужен ли им отдельный тип?
6. **Bet-and-get.** «Первая ставка возвращается фрибетом при выигрыше или проигрыше» (adjarabet Turbo Start, daznbet): называют ли профессионалы это когда-нибудь cashback? Нужен ли отдельный тип «bet-and-get», вместе с "Bet £10 get £30"?
7. **Метка risk-free.** Нужно ли переименовать тип `risk_free_bet` в «возврат первой ставки» (no-sweat), с учётом британских и американских правил формулировок?
8. **Особый расчёт.** Super Sub, VBET Sub-On и daznbet "Assurance Buteur" (ставка выигрывает, если забивает игрок, вышедший на замену) — это промоакции или функции продукта? Должны ли они быть в одном типе с money-back-офферами, такими как «возврат при ничьей 0-0»?
9. **Джекпоты и дополнения в бинго.** Что из этого промоакции: постоянный джекпот комнаты (Mecca Premiere Jackpots), новая вечерняя джекпот-сессия, датированное увеличение джекпота (National Bingo Game до £250,000), «4-уровневый растущий джекпот» в спортбуке и гарантия сервиса с выплатой бесплатными билетами (Mecca Max Promise)?
10. **Известные названия кампаний.** Может ли система классифицировать голый заголовок, например "DROPS & WINS", по известной структуре индустрии (drops + турниры)? Или только по словам, которые есть на странице?
11. **Реферальная комиссия.** "15% commission for your referrals" — это промоакция refer-a-friend для игроков или B2B-партнёрская программа? Как отличить их по заголовку?
12. **Формулировки express.** В армянском языке или в СНГ значит ли "Express Bonus" acca boost? Является ли "Express Cashback | Bonus — choose Bonus or Cashback" двумя наградами на выбор? Платит ли "Multiple Insurance" когда-нибудь, если проигрывают *все* исходы?
13. **«League».** Что описывает "Toto League — play, collect points, get prizes": соревнование с рейтингом, схему очков лояльности или ни то, ни другое?
14. **Игровой формат или промоакция.** Stake Poker "JAQKpot! — Spin to win, up to $1,000,000, a brand-new format" — это покерный игровой формат (продукт) или промоакция?
15. **Джекпоты провайдеров.** Является ли промоакцией джекпот на побочную ставку от провайдера, который рекламирует оператор ("Increasing Blackjackpot from BetConstruct to Live Casino")?
16. **Депозитные бонусы.** Должны ли welcome-, reload- и high-roller-бонусы на депозит быть одним типом «deposit match» с полями аудитории и порога? Каким типом должна быть карточка, где написано только «Бонус с депозита»?
17. **Свойства, а не типы.** Согласны ли вы убрать `deposit_match_spins` (всегда два компонента), `wager_free_reward` (поле вейджера), `event_promotion` (тема) и `happy_hour` (временное окно)?
18. **Нарды.** К какой вертикали относится турнир по нардам или костям? Нужно ли добавить в таксономию вертикаль «игры на навык» (skill games)? К какому типу продукта это относится по UKGC?
19. **Пробелы в охвате.** Нужно ли добавить в покерный список splash pots / cash drops и high-hand bonuses (расширив "bad beat jackpot" до "poker hand jackpot")? Достаточно ли часто `payment_method_bonus`, `high_roller_bonus`, `free_play` и `live_bet_bonus` встречаются на реальных страницах промоакций, чтобы их оставить?
20. **Live-казино.** Нужно ли заменить `game_show_promo` и `live_table_promo` общими типами, ограниченными live-казино, и оставить только тип «бонус за руку или исход» (lucky cards, бонусы за руку в блэкджеке)?
