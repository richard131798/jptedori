export type AgeGroup = 'u40' | '40to64';
export type DependentsType = 'none' | 'spouse' | 'two';
export type BonusMonths = 0 | 2 | 4;
export type PrefectureKey = 'tokyo' | 'osaka' | 'aichi' | 'fukuoka';

export interface PrefectureSpec {
  key: PrefectureKey;
  label: string;
  shortLabel: string;
  /** 2026年度 協会けんぽ健康保険料率（労使合計, %） */
  healthTotalRatePct: number;
  /** 従業員負担分（折半, 小数） */
  healthEmployeeRate: number;
}

export const PREFECTURES: Record<PrefectureKey, PrefectureSpec> = {
  tokyo: {
    key: 'tokyo',
    label: '東京・協会けんぽ',
    shortLabel: '東京',
    healthTotalRatePct: 9.91,
    healthEmployeeRate: 0.04955,
  },
  osaka: {
    key: 'osaka',
    label: '大阪・協会けんぽ',
    shortLabel: '大阪',
    healthTotalRatePct: 10.24,
    healthEmployeeRate: 0.0512,
  },
  aichi: {
    key: 'aichi',
    label: '愛知・協会けんぽ',
    shortLabel: '愛知',
    healthTotalRatePct: 10.03,
    healthEmployeeRate: 0.05015,
  },
  fukuoka: {
    key: 'fukuoka',
    label: '福岡・協会けんぽ',
    shortLabel: '福岡',
    healthTotalRatePct: 10.31,
    healthEmployeeRate: 0.05155,
  },
};

export interface TedoriInput {
  /** 年収（万円）: 200〜2000 */
  grossMan: number;
  ageGroup: AgeGroup;
  dependents: DependentsType;
  bonusMonths: BonusMonths;
  prefecture: PrefectureKey;
}

export interface TedoriBreakdown {
  grossYen: number;
  grossMan: number;
  annualNet: number;
  monthlyNetAvg: number;
  monthlyNetRegular: number;
  bonusNetEach: number;
  takeHomeRate: number;
  incomeTax: number;
  residentTax: number;
  healthIns: number;
  careIns: number;
  pension: number;
  employmentIns: number;
  totalSocial: number;
  totalTax: number;
  totalDeduction: number;
  employmentDeduction: number;
  taxableIncomeIT: number;
  taxableIncomeRT: number;
  marginalIncomeTaxRatePct: number;
  furusatoLimit: number;
}

/** 給与所得控除（2025/2026年税制改正：最低保障額65万円反映） */
export function calcEmploymentIncomeDeduction(grossYen: number): number {
  if (grossYen <= 1_900_000) return 650_000;
  if (grossYen <= 3_600_000) return Math.floor(grossYen * 0.3 + 80_000);
  if (grossYen <= 6_600_000) return Math.floor(grossYen * 0.2 + 440_000);
  if (grossYen <= 8_500_000) return Math.floor(grossYen * 0.1 + 1_100_000);
  return 1_950_000;
}

/** 所得税の基礎控除（2025/2026年税制改正特例：合計所得に応じた段階控除） */
export function calcBasicDeductionIT(totalIncome: number): number {
  if (totalIncome <= 1_320_000) return 950_000;
  if (totalIncome <= 3_360_000) return 880_000;
  if (totalIncome <= 4_890_000) return 680_000;
  if (totalIncome <= 6_550_000) return 630_000;
  if (totalIncome <= 23_500_000) return 580_000;
  if (totalIncome <= 24_000_000) return 480_000;
  if (totalIncome <= 24_500_000) return 320_000;
  if (totalIncome <= 25_000_000) return 160_000;
  return 0;
}

/** 所得税 速算表（復興特別所得税2.1%乗算前） */
function calcIncomeTaxRaw(taxableIncome: number): { tax: number; ratePct: number } {
  if (taxableIncome <= 0) return { tax: 0, ratePct: 5 };
  if (taxableIncome <= 1_949_000) return { tax: taxableIncome * 0.05, ratePct: 5 };
  if (taxableIncome <= 3_299_000) return { tax: taxableIncome * 0.1 - 97_500, ratePct: 10 };
  if (taxableIncome <= 6_949_000) return { tax: taxableIncome * 0.2 - 427_500, ratePct: 20 };
  if (taxableIncome <= 8_999_000) return { tax: taxableIncome * 0.23 - 636_000, ratePct: 23 };
  if (taxableIncome <= 17_999_000) return { tax: taxableIncome * 0.33 - 1_536_000, ratePct: 33 };
  if (taxableIncome <= 39_999_000) return { tax: taxableIncome * 0.4 - 2_796_000, ratePct: 40 };
  return { tax: taxableIncome * 0.45 - 4_796_000, ratePct: 45 };
}

/**
 * 2026・2027年 日本の給与手取り計算エンジン
 * 根拠: 国税庁（所得税・給与所得控除・基礎控除）、厚生労働省（厚生年金・雇用保険）、協会けんぽ（健康保険・介護保険）
 */
export function calculateTedori(rawInput: Partial<TedoriInput>): TedoriBreakdown {
  const grossMan = Math.min(2000, Math.max(200, Math.round(Number(rawInput.grossMan || 500) / 10) * 10));
  const ageGroup: AgeGroup = rawInput.ageGroup === '40to64' ? '40to64' : 'u40';
  const dependents: DependentsType =
    rawInput.dependents === 'spouse' || rawInput.dependents === 'two' ? rawInput.dependents : 'none';
  const bonusMonths: BonusMonths =
    rawInput.bonusMonths === 0 || rawInput.bonusMonths === 4 ? rawInput.bonusMonths : 2;
  const prefecture: PrefectureKey =
    rawInput.prefecture && rawInput.prefecture in PREFECTURES ? rawInput.prefecture : 'tokyo';

  const grossYen = grossMan * 10_000;
  const pref = PREFECTURES[prefecture];

  // 月額給与・賞与分解（賞与は年2回均等支給を前提）
  const monthlyGross = grossYen / (12 + bonusMonths);
  const annualRegularGross = monthlyGross * 12;
  const annualBonusGross = Math.max(0, grossYen - annualRegularGross);

  // 健康保険・介護保険の標準報酬上限（月額139万円、賞与年573万円）
  const healthMonthlyBase = Math.min(monthlyGross, 1_390_000) * 12;
  const healthBonusBase = Math.min(annualBonusGross, 5_730_000);
  const healthTotalBase = healthMonthlyBase + healthBonusBase;

  const healthIns = Math.round(healthTotalBase * pref.healthEmployeeRate);
  // 介護保険（40〜64歳）: 2026年度 1.59% 労使折半 = 0.795%
  const careIns = ageGroup === '40to64' ? Math.round(healthTotalBase * 0.00795) : 0;

  // 厚生年金: 18.3% 労使折半 = 9.15%（標準報酬月額上限65万円、賞与1回上限150万円×年2回=300万円）
  const pensionMonthlyBase = Math.min(monthlyGross, 650_000) * 12;
  const pensionBonusBase = bonusMonths > 0 ? Math.min(annualBonusGross / 2, 1_500_000) * 2 : 0;
  const pension = Math.round((pensionMonthlyBase + pensionBonusBase) * 0.0915);

  // 雇用保険（一般の事業 2026年度 労働者負担 0.55%）
  const employmentIns = Math.round(grossYen * 0.0055);

  const totalSocial = healthIns + careIns + pension + employmentIns;

  // 給与所得
  const employmentDeduction = calcEmploymentIncomeDeduction(grossYen);
  const salaryIncome = Math.max(0, grossYen - employmentDeduction);

  // 配偶者控除・扶養控除（所得税 / 住民税）
  let spouseDedIT = 0;
  let spouseDedRT = 0;
  if (dependents === 'spouse' || dependents === 'two') {
    if (salaryIncome <= 9_000_000) {
      spouseDedIT = 380_000;
      spouseDedRT = 330_000;
    } else if (salaryIncome <= 9_500_000) {
      spouseDedIT = 260_000;
      spouseDedRT = 220_000;
    } else if (salaryIncome <= 10_000_000) {
      spouseDedIT = 130_000;
      spouseDedRT = 110_000;
    }
  }
  const extraDepIT = dependents === 'two' ? 380_000 : 0;
  const extraDepRT = dependents === 'two' ? 330_000 : 0;

  // 所得税
  const basicDedIT = calcBasicDeductionIT(salaryIncome);
  const taxableIncomeIT = Math.max(
    0,
    Math.floor((salaryIncome - totalSocial - basicDedIT - spouseDedIT - extraDepIT) / 1000) * 1000
  );
  const rawIT = calcIncomeTaxRaw(taxableIncomeIT);
  const incomeTax = Math.floor((rawIT.tax * 1.021) / 100) * 100;

  // 住民税（所得割10% + 均等割5,000円 - 調整控除2,500円）
  const basicDedRT = salaryIncome <= 24_000_000 ? 430_000 : 0;
  const taxableIncomeRT = Math.max(
    0,
    Math.floor((salaryIncome - totalSocial - basicDedRT - spouseDedRT - extraDepRT) / 1000) * 1000
  );
  const residentIncomeLevy = Math.max(0, Math.round(taxableIncomeRT * 0.1) - 2_500);
  const residentTax = taxableIncomeRT > 0 ? Math.floor((residentIncomeLevy + 5_000) / 100) * 100 : 0;

  const totalTax = incomeTax + residentTax;
  const totalDeduction = totalSocial + totalTax;
  const annualNet = Math.max(0, grossYen - totalDeduction);
  const takeHomeRate = Number(((annualNet / grossYen) * 100).toFixed(1));

  // 月額手取りの按分
  const monthlyNetAvg = Math.round(annualNet / 12);
  const netRatio = annualNet / grossYen;
  const monthlyNetRegular = Math.round(monthlyGross * netRatio);
  const bonusNetEach = bonusMonths > 0 ? Math.round((annualBonusGross / 2) * netRatio) : 0;

  // ふるさと納税 控除上限目安（住民税所得割額の20%上限式）
  const denom = 0.9 - (rawIT.ratePct / 100) * 1.021;
  const furusatoRaw = residentIncomeLevy > 0 && denom > 0 ? (residentIncomeLevy * 0.2) / denom + 2_000 : 0;
  const furusatoLimit = Math.max(0, Math.floor(furusatoRaw / 1000) * 1000);

  return {
    grossYen,
    grossMan,
    annualNet,
    monthlyNetAvg,
    monthlyNetRegular,
    bonusNetEach,
    takeHomeRate,
    incomeTax,
    residentTax,
    healthIns,
    careIns,
    pension,
    employmentIns,
    totalSocial,
    totalTax,
    totalDeduction,
    employmentDeduction,
    taxableIncomeIT,
    taxableIncomeRT,
    marginalIncomeTaxRatePct: rawIT.ratePct,
    furusatoLimit,
  };
}

export function formatYen(yen: number): string {
  return `${Math.round(yen).toLocaleString('ja-JP')}円`;
}

export function formatMan(yen: number, digits = 1): string {
  return `${(yen / 10_000).toFixed(digits)}万円`;
}

export interface SalaryTierMeta {
  slug: string;
  grossMan: number;
  label: string;
  uniqueIntro: string;
  taxBracketNote: string;
  lifeBudgetTip: string;
  furusatoNote: string;
  whoShouldSkip: string;
  faq: { q: string; a: string }[];
}

export const SALARY_TIERS: SalaryTierMeta[] = [
  {
    slug: '200man',
    grossMan: 200,
    label: '年収200万円',
    uniqueIntro:
      '年収200万円は新卒初任給前後・契約社員・時短勤務などで多いレンジです。2026年税制改正の基礎控除引き上げと給与所得控除65万円により、所得税の負担は極めて小さく、手取り率は約8割台前半をキープできます。',
    taxBracketNote: '所得税率は最低区分の5%。社会保険料（健康保険・厚生年金・雇用保険）が控除総額の約75%以上を占めます。',
    lifeBudgetTip: '家賃目安は手取り月額の30%以内（約4.2万〜4.8万円）。通信費とサブスクを固定費から見直すと月2万円の貯蓄余力が生まれます。',
    furusatoNote: 'ふるさと納税の控除上限は独身で約1.5万円前後。自己負担2,000円を差し引いても実質メリットは出るため、日用品・米など実用返礼品が効率的です。',
    whoShouldSkip: '扶養控除の対象となるパート・アルバイト勤務（社会保険非加入）の方は、本ツールの社会保険計算とは控除額が大きく異なります。',
    faq: [
      { q: '年収200万円の月収手取りはいくらですか？', a: '賞与なし（12分割）で月額約13.6万円前後、賞与2ヶ月分ありの場合は毎月の手取り約11.7万円＋賞与1回約11.7万円が目安です。' },
      { q: '年収200万円は住民税非課税になりますか？', a: '独身（扶養なし）の場合は課税対象となり年額約6〜7万円前後がかかります。扶養家族が複数いる場合は非課税となる自治体もあります。' },
    ],
  },
  {
    slug: '250man',
    grossMan: 250,
    label: '年収250万円',
    uniqueIntro:
      '年収250万円は社会人1〜2年目や地方都市の一般事務・サービス業で標準的な帯域です。社会保険料の定率負担がそのまま効くため、額面が50万円増えても手取り増は約38〜40万円前後になります。',
    taxBracketNote: '課税所得は195万円未満に収まり、所得税率は5%のまま据え置きです。住民税は前年所得に対して翌年6月から天引きされます。',
    lifeBudgetTip: '新卒2年目の6月から住民税の特別徴収が始まるため、1年目より手取りが月約8,000円〜1万円下がる点に注意が必要です。',
    furusatoNote: '独身でのふるさと納税上限は約2.1万〜2.3万円が目安。1万円×2自治体程度でワンストップ特例を使うと管理が簡単です。',
    whoShouldSkip: '入社1年目で前年の給与所得がなかった方は、翌年5月まで住民税が0円のため実際の手取りは試算値より月約8,000円高くなります。',
    faq: [
      { q: '年収250万円で一人暮らしは可能ですか？', a: '家賃5.5万円以下のエリアであれば十分に可能です。手取り月額約16.7万円（賞与なし）に対し、食費・光熱費を6万円以内に抑えれば毎月3万円前後の積立ができます。' },
      { q: '40歳を超えると手取りはどれくらい減りますか？', a: '介護保険料（年約2万円）が追加されるため、月額約1,600円ほど手取りが減ります。' },
    ],
  },
  {
    slug: '300man',
    grossMan: 300,
    label: '年収300万円',
    uniqueIntro:
      '年収300万円は日本の給与所得者の中で最も人数の多いボリュームゾーンのひとつです。所得税率5%の恩恵を受けつつ、年間手取りは約238万〜242万円（手取り率約80%）前後になります。',
    taxBracketNote: '給与所得控除は98万円。社会保険料が年約45万円前後かかり、所得税・住民税の合計は年約16万円前後です。',
    lifeBudgetTip: '賞与2ヶ月分の場合、毎月の給与手取りは約17.1万円、ボーナス1回あたり約17.1万円が目安。毎月の固定費は15万円以内に設計すると賞与を全額貯蓄・投資に回せます。',
    furusatoNote: '独身で年間約2.8万円が控除上限の目安。配偶者控除を適用すると上限は1.9万円前後まで下がるため事前確認が必須です。',
    whoShouldSkip: '個人事業主・フリーランス（国民健康保険・国民年金加入）は社会保険の計算体系が異なるため、会社員向けの本試算は使えません。',
    faq: [
      { q: '年収300万円の手取りは月いくらですか？', a: '賞与なしで月約20.0万円、賞与2ヶ月ありで毎月の手取り約17.1万円（＋賞与年2回）が2026年基準の目安です。' },
      { q: '年収300万円からiDeCoを始めると節税になりますか？', a: '所得税5%＋住民税10%＝合計約15%の節税効果があり、月1万円（年12万円）の積立で年約1.8万円の税金が戻ります。' },
    ],
  },
  {
    slug: '350man',
    grossMan: 350,
    label: '年収350万円',
    uniqueIntro:
      '年収350万円は20代中盤の正社員や中堅企業の一般職に多い水準です。手取り月額が20万円台前半に安定して乗るラインであり、新NISAのつみたて投資枠を本格活用し始める層が増えます。',
    taxBracketNote: 'まだ所得税率5%ゾーンに収まるケースが多く、昇給分に対する手残り効率（約78%）が高いのが特徴です。',
    lifeBudgetTip: '家賃6.5万〜7.5万円が無理のない上限。ボーナス込みで年間50万円以上の貯蓄ペースを作りやすいレンジです。',
    furusatoNote: '独身で上限目安は約3.5万円。日用品や冷凍食品を3回に分けて申し込むと食費の圧縮効果が高まります。',
    whoShouldSkip: '住宅ローン控除（初年度）や高額な医療費控除がある方は、実際の所得税・住民税がさらに軽減されるため確定申告試算を併用してください。',
    faq: [
      { q: '年収350万円の手取り総額はいくらですか？', a: '40歳未満・独身・東京（協会けんぽ）の条件で年間約276万〜279万円（手取り率約79%）が目安です。' },
      { q: '年収300万円から350万円に上がると手取りはいくら増えますか？', a: '額面50万円増に対し、手取りは年間約38万円（月換算で約3.1万円）増えます。' },
    ],
  },
  {
    slug: '400man',
    grossMan: 400,
    label: '年収400万円',
    uniqueIntro:
      '年収400万円は日本の給与所得者の中央値に近い重要ベンチマークです。年間手取りは約314万円前後となり、賞与なしなら月26万円台、賞与2ヶ月分ありなら毎月約22.4万円が手元に残ります。',
    taxBracketNote: '給与所得控除の計算式が「360万円超〜660万円」区分（20%＋44万円）に切り替わり、課税所得はちょうど195万円の境界付近に近づきます。',
    lifeBudgetTip: '手取り314万円は一人暮らしなら都内でも余裕を持って生活でき、月5万円の新NISA積立と年間旅行費の両立が現実的なラインです。',
    furusatoNote: '独身の上限目安は約4.2万円。40〜64歳（介護保険あり）は社会保険料控除が増える分、上限が約1,000〜2,000円下がります。',
    whoShouldSkip: '通勤手当が月5万円を超えるなど非課税通勤費が大きい場合、標準報酬月額が1〜2等級上がり社会保険料が試算より高くなることがあります。',
    faq: [
      { q: '年収400万円の手取り率はどのくらいですか？', a: '2026年基準で独身・40歳未満なら約78.5%前後、40歳以上（介護保険あり）で約77.8%前後です。' },
      { q: '年収400万円で賞与4ヶ月分だと毎月の手取りは？', a: '16分割（月給×12＋賞与4ヶ月）の場合、毎月の手取りは約19.6万円、夏冬の賞与手取りが各約39.3万円になります。' },
    ],
  },
  {
    slug: '450man',
    grossMan: 450,
    label: '年収450万円',
    uniqueIntro:
      '年収450万円は国税庁「民間給与実態統計調査」の日本の平均給与（約460万円）に最も近い水準です。独身・40歳未満では年間手取りが約351万円前後となります。',
    taxBracketNote: '独身の場合、課税所得が195万円を超え始め、超過部分に所得税率10%が適用される分岐点です。ただし累進課税のため全体の手取り率が急落することはありません。',
    lifeBudgetTip: '平均年収ゾーンでは「ふるさと納税＋iDeCo/企業型DC＋新NISA」の3点セットを整えるだけで、10年後の資産差が数百万円単位で開きます。',
    furusatoNote: '独身の上限目安は約5.2万円。所得税率10%ゾーンに入るとふるさと納税の上限の伸び幅が一段と大きくなります。',
    whoShouldSkip: '組合健保（IT健保・大企業健保など）に加入している方は、協会けんぽより保険料率が1〜2%低く、手取りが年4〜8万円多くなる傾向があります。',
    faq: [
      { q: '年収450万円の月額手取りはいくらですか？', a: '賞与なしで月約29.3万円、賞与2ヶ月分ありなら毎月約25.1万円＋賞与1回約25.1万円が目安です。' },
      { q: '配偶者ありと独身で手取りはいくら違いますか？', a: '配偶者控除（所得税38万円・住民税33万円）により、年間約7.1万円（月約6,000円）手取りが増えます。' },
    ],
  },
  {
    slug: '500man',
    grossMan: 500,
    label: '年収500万円',
    uniqueIntro:
      '年収500万円は転職市場やライフプラン設計で最も検索される節目です。2026年基準（40歳未満・独身・東京）で年間手取りは約388万円、手取り率は約77.6%となります。',
    taxBracketNote: '所得税率は10%ゾーン。社会保険料が年約74万円、所得税・住民税が合計約38万円となり、控除総額は約112万円です。',
    lifeBudgetTip: '賞与2ヶ月ありで毎月の手取りは約27.7万円。住宅費を9万円以内に抑えれば、手取りの20%（月6.5万円相当）を無理なく資産形成に回せます。',
    furusatoNote: '独身の上限目安は約6.1万円。配偶者ありの場合は約4.9万円前後になるため、年末調整前に必ず扶養条件を合わせて確認しましょう。',
    whoShouldSkip: '確定拠出年金（iDeCo）を月2.3万円拠出している方は、小規模企業共済等掛金控除により税金が年約5.5万円減り、ふるさと納税上限も約6,000円下がります。',
    faq: [
      { q: '年収500万円の手取りは本当に400万円を切りますか？', a: 'はい。独身・40歳未満で年間手取りは約388万円前後です。扶養家族が2名いる場合は約402万円前後と400万円台に乗ります。' },
      { q: '年収500万円で引かれる税金と社会保険料の内訳は？', a: '厚生年金約45.8万円、健康保険約24.8万円、雇用保険約2.8万円、住民税約24.5万円、所得税約13.6万円が目安です。' },
    ],
  },
  {
    slug: '550man',
    grossMan: 550,
    label: '年収550万円',
    uniqueIntro:
      '年収550万円は30代の専門職・エンジニア・中堅メーカー総合職で多いレンジです。年間手取りは420万円台に乗り、賞与なし換算で月収手取り35万円台に到達します。',
    taxBracketNote: '所得税率10%ゾーンの中盤。社会保険料は年約81万円を超え、控除額全体の約6割強を占めます。',
    lifeBudgetTip: '共働き世帯で片方が550万円の場合、世帯手取りの余裕度が大きく上がり、教育費積立とNISA満額投資の設計がしやすくなります。',
    furusatoNote: '独身の上限目安は約7.0万円。5自治体以内のワンストップ特例を使うなら1.4万円前後の返礼品を5つ選ぶと効率的です。',
    whoShouldSkip: '副業で年間20万円超の雑所得・事業所得がある方は、総合課税で合算されるため本試算より住民税・所得税が上乗せされます。',
    faq: [
      { q: '年収550万円の手取り月額はいくらですか？', a: '賞与なしで月約35.4万円、賞与2ヶ月分ありなら毎月約30.3万円＋賞与年2回が目安です。' },
      { q: '年収500万円から550万円に昇給すると手取りはいくら増えますか？', a: '額面50万円増に対し、手取りは年間約36万円（月約3万円）増えます。' },
    ],
  },
  {
    slug: '600man',
    grossMan: 600,
    label: '年収600万円',
    uniqueIntro:
      '年収600万円は全給与所得者の上位約20%前後にあたる水準です。年間手取りは約460万円（手取り率約76.7%）、賞与2ヶ月分ありで毎月約32.9万円が手元に残ります。',
    taxBracketNote: '課税所得が330万円に近づく境目です。600万円までは独身でも所得税率10%内に収まるケースが多く、税負担の急増はまだ起きません。',
    lifeBudgetTip: '年間手取り460万円あれば、都心近郊での二人暮らしや子育て初期の固定費をカバーしつつ、年間100万円以上の投資余力を作れます。',
    furusatoNote: '独身で年間約7.8万円前後が控除上限の目安。自治体数が6以上になる場合はe-Tax確定申告に切り替える方がスムーズです。',
    whoShouldSkip: 'ストックオプション行使益やRSU（譲渡制限付株式）がある外資系社員の方は、給与所得の急増により累進税率が1〜2段階上がる点にご注意ください。',
    faq: [
      { q: '年収600万円の税金・社会保険料は年間いくら引かれますか？', a: '40歳未満・独身で合計約140万円（社会保険約89万円＋所得税・住民税約51万円）が目安です。' },
      { q: '年収600万円で賞与4ヶ月の場合の月給手取りは？', a: '毎月の手取りは約28.8万円、夏冬の賞与手取りが各約57.5万円となります。' },
    ],
  },
  {
    slug: '650man',
    grossMan: 650,
    label: '年収650万円',
    uniqueIntro:
      '年収650万円は課長代理・シニアエンジニア・専門職の中核レンジです。独身では所得税率20%ゾーンに差し掛かり始め、節税対策（iDeCo・ふるさと納税・生命保険料控除）のリターンが一気に高まります。',
    taxBracketNote: '給与所得控除の計算式が「660万円」で次の区分（10%＋110万円）へ切り替わる直前の帯域です。',
    lifeBudgetTip: '所得税率20%＋住民税10%＝限界税率約30%のゾーンに入るため、iDeCo月2.3万円（年27.6万円）の節税額は年間約8.3万円に跳ね上がります。',
    furusatoNote: '独身の上限目安は約9.8万〜10万円台に乗るケースが多く、家計の食品・日用品をふるさと納税で年間通じて賄えます。',
    whoShouldSkip: '40歳未満と40歳以上で介護保険料の差が年約5.2万円生じるため、40歳到達年度は年齢トグルを切り替えて確認してください。',
    faq: [
      { q: '年収650万円の手取り総額はいくらですか？', a: '40歳未満・独身・東京で年間約495万円前後（手取り率約76.2%）です。' },
      { q: '年収650万円から手取りが伸びにくくなるのは本当ですか？', a: '課税所得330万円超の部分に所得税率20%がかかるため、額面50万円増あたりの手取り増は約33〜34万円にやや鈍化します。' },
    ],
  },
  {
    slug: '700man',
    grossMan: 700,
    label: '年収700万円',
    uniqueIntro:
      '年収700万円は年間手取りが500万円の大台（約528万円前後）を明確に超える水準です。所得税率20%ゾーンに入り、手取り率は約75.5%前後となります。',
    taxBracketNote: '給与所得控除は180万円。社会保険料が年間約103万円と100万円の大台を超え、税・社保の合計控除は約172万円に達します。',
    lifeBudgetTip: '手取り月額は約44.0万円（賞与なし換算）。住宅ローンを組む場合、無理のない返済比率は手取りの25%（月11万円）以内が安全圏です。',
    furusatoNote: '独身の上限目安は約10.9万円。高額家電や定期便（米・肉・フルーツ）を組み合わせると消化しやすくなります。',
    whoShouldSkip: '扶養控除の対象となる19歳〜22歳の大学生（特定扶養親族：所得税63万円控除）がいる世帯は、一般扶養より税金がさらに軽減されます。',
    faq: [
      { q: '年収700万円で手取りは月いくらですか？', a: '賞与なしで月約44.0万円、賞与2ヶ月分ありなら毎月約37.7万円＋賞与1回約37.7万円が目安です。' },
      { q: '年収700万円の手取り率は？', a: '40歳未満・独身で約75.5%、40〜64歳（介護保険あり）で約74.8%前後です。' },
    ],
  },
  {
    slug: '750man',
    grossMan: 750,
    label: '年収750万円',
    uniqueIntro:
      '年収750万円は大手企業の課長候補やハイクラス転職の入口となるレンジです。厚生年金の標準報酬月額上限（月65万円＝年780万円相当）に近づくため、この先の昇給では年金保険料の増加が緩やかになります。',
    taxBracketNote: '所得税率20%ゾーン。控除合計は約189万円前後となり、年間手取りは約561万円です。',
    lifeBudgetTip: '所得税・住民税の負担感が強まるため、企業型DCのマッチング拠出やiDeCoを上限まで活用すると実効手取り率を1〜2%押し上げられます。',
    furusatoNote: '独身の上限目安は約12.1万円。年末の駆け込み注文は配送が集中するため、上半期に半分消化するのが実務的です。',
    whoShouldSkip: '賞与比率が非常に高い（年6ヶ月以上など）年俸構成の場合、厚生年金の月額上限と賞与上限の当たり方が変わるため前後数万円の誤差が出ます。',
    faq: [
      { q: '年収750万円の手取りはいくらですか？', a: '40歳未満・独身・東京で年間約561万円（月額平均約46.8万円）が目安です。' },
      { q: '年収700万円から750万円で手取りはどれくらい増えますか？', a: '額面50万円増に対し、手取りは年間約33万円（月約2.8万円）増加します。' },
    ],
  },
  {
    slug: '800man',
    grossMan: 800,
    label: '年収800万円',
    uniqueIntro:
      '年収800万円は日本の給与所得者の上位約10%前後のハイクラス水準です。年間手取りは約594万円前後（手取り率約74.3%）となり、賞与なし換算で月約49.5万円が手元に残ります。',
    taxBracketNote: '賞与なしの場合、月額給与が約66.7万円となり厚生年金の標準報酬月額上限（65万円）に到達します。賞与ありの場合は賞与分にも別途9.15%が掛かります。',
    lifeBudgetTip: '「年収800万が一番コスパが良い」と言われるのは、給与所得控除の上限（850万円）の手前であり、かつ厚生年金月額上限に近づくためです。',
    furusatoNote: '独身の上限目安は約13.2万円。配偶者ありの場合は約12.1万円前後です。',
    whoShouldSkip: '23歳未満の扶養親族や特別障害者控除がある場合は、所得金額調整控除（年収850万円超で適用）の対象外ながら各種人的控除の追加計算が必要です。',
    faq: [
      { q: '年収800万円の手取りは600万円に届きますか？', a: '独身・40歳未満では約594万円とわずかに600万円を下回ります。配偶者控除や扶養控除があれば605万〜615万円台に乗ります。' },
      { q: '年収800万円で賞与2ヶ月ありの毎月手取りは？', a: '毎月の手取りは約42.5万円、賞与1回あたりの手取りも約42.5万円（年2回）が目安です。' },
    ],
  },
  {
    slug: '850man',
    grossMan: 850,
    label: '年収850万円',
    uniqueIntro:
      '年収850万円は給与所得控除が上限（195万円）で頭打ちになる重要な転換点です。これ以上の昇給では給与所得控除が増えないため、850万円超の1円ごとにダイレクトに課税所得が増えます。',
    taxBracketNote: '給与所得控除195万円（上限）。ただし23歳未満の扶養親族がいる子育て世帯は「所得金額調整控除」で最大15万円の追加控除が受けられます。',
    lifeBudgetTip: '850万円を超えると社会保険料の上限効果（厚生年金）と給与所得控除の頭打ちが同時に起きます。手取り率は約73.5%前後です。',
    furusatoNote: '独身の上限目安は約14.3万円。ふるさと納税の枠が大きい分、旅行クーポンや体験型返礼品も選択肢に入ります。',
    whoShouldSkip: '23歳未満の扶養親族がいる世帯は、年収850万円超で「所得金額調整控除（最大15万円）」が適用され、本試算より税金が数万円軽くなります。',
    faq: [
      { q: '年収850万円の手取りはいくらですか？', a: '40歳未満・独身・東京で年間約625万円前後（月額平均約52.1万円）です。' },
      { q: '年収850万円の壁とは何ですか？', a: '給与所得控除の上限（195万円）に達し、控除額がそれ以上増えなくなる税制上の節目を指します。' },
    ],
  },
  {
    slug: '900man',
    grossMan: 900,
    label: '年収900万円',
    uniqueIntro:
      '年収900万円は管理職・コンサルタント・外資系シニア職で一般的な帯域です。年間手取りは約656万〜660万円前後となり、手取り率は約73%前後で推移します。',
    taxBracketNote: '給与所得控除は195万円で固定。所得税率は20%ゾーンの上位にあり、賞与の支給回数・金額によって厚生年金負担が変動します。',
    lifeBudgetTip: '手取り月55万円クラス。新NISAの年間上限360万円（月30万円）のうち、まず月15〜20万円を自動化すると資産形成が加速します。',
    furusatoNote: '独身の上限目安は約15.5万円。配偶者控除ありでも約14.4万円と十分な枠があります。',
    whoShouldSkip: '海外赴任中（非居住者）や確定申告で不動産所得の損益通算を行う方は、給与単独の本試算とは税額が大きく異なります。',
    faq: [
      { q: '年収900万円で引かれる税金と社会保険料は？', a: '40歳未満・独身で合計約242万円（社会保険約124万円＋所得税・住民税約118万円）が目安です。' },
      { q: '年収900万円で賞与4ヶ月の場合の月給手取りは？', a: '毎月の手取りは約41.1万円、夏冬の賞与手取りが各約82.3万円となります。' },
    ],
  },
  {
    slug: '1000man',
    grossMan: 1000,
    label: '年収1,000万円',
    uniqueIntro:
      '年収1,000万円は日本の給与所得者の上位約5%前後の象徴的な節目です。2026年基準（40歳未満・独身・東京）で年間手取りは約722万〜728万円、手取り率は約72.5%前後となります。',
    taxBracketNote: '課税所得が695万円に近づく境目（所得税率20%→23%）。厚生年金は月額上限（65万円）に達しており、健康保険・税金の比重が高まります。',
    lifeBudgetTip: '賞与2ヶ月ありで毎月の手取りは約51.8万円。額面1,000万円でも税金・社保で約275万円が引かれるため、手取りベースでのキャッシュフロー設計が不可欠です。',
    furusatoNote: '独身の上限目安は約18万円前後。配偶者控除は給与所得900万円超（年収約1,095万円超）から段階的に縮小されるため、年収1,000万円ではまだ満額適用されます。',
    whoShouldSkip: '法人役員（役員報酬のみ・賞与なし）で社会保険の最適化を行っている場合、賞与ありの一般会社員と厚生年金・健保の負担額が異なります。',
    faq: [
      { q: '年収1,000万円の手取りは本当に720万円ほどですか？', a: 'はい。独身・40歳未満で約725万円、40〜64歳（介護保険あり）で約718万円前後が目安です。' },
      { q: '年収1,000万円で配偶者控除は受けられますか？', a: '給与所得が805万円（900万円以下）のため、配偶者の所得要件を満たせば満額（所得税38万円・住民税33万円）の配偶者控除を受けられます。' },
    ],
  },
  {
    slug: '1100man',
    grossMan: 1100,
    label: '年収1,100万円',
    uniqueIntro:
      '年収1,100万円は所得税率が23%へ切り替わり、同時に配偶者控除の段階縮小（給与所得900万円超＝年収約1,095万円超）が始まる帯域です。年間手取りは約785万円前後になります。',
    taxBracketNote: '限界税率は所得税23%＋復興税＋住民税10%＝約33.5%。賞与なしの場合は月額給与91.7万円となり、厚生年金は完全に頭打ちです。',
    lifeBudgetTip: '限界税率が33%を超えるため、iDeCo・企業型DC・ふるさと納税の節税リターンが極めて高く、使わない場合の機会損失が大きくなります。',
    furusatoNote: '独身の上限目安は約21万〜22万円。所得税率23%への上昇により上限額の伸びが加速します。',
    whoShouldSkip: '住宅ローン控除は合計所得金額2,000万円以下が要件のため1,100万円では適用可能ですが、初年度は確定申告が必要です。',
    faq: [
      { q: '年収1,100万円の手取り月額はいくらですか？', a: '賞与なしで月約65.5万円、賞与2ヶ月分ありなら毎月約56.1万円＋賞与年2回が目安です。' },
      { q: '年収1,000万円から1,100万円に上がると手取りはいくら増えますか？', a: '額面100万円増に対し、手取りは約60〜63万円（月約5万円）の増加となります。' },
    ],
  },
  {
    slug: '1200man',
    grossMan: 1200,
    label: '年収1,200万円',
    uniqueIntro:
      '年収1,200万円は大企業部長クラス・外資系マネージャー・勤務医などに多いレンジです。年間手取りは約846万〜852万円前後（手取り率約70.8%）。ここから配偶者控除が完全に適用外（給与所得1,000万円超）になります。',
    taxBracketNote: '給与所得は1,005万円となり配偶者控除は0円。所得税率23%ゾーンの上位に位置し、年間控除総額は約350万円前後に達します。',
    lifeBudgetTip: '手取り850万円は日本の世帯上位層。固定費を年収800万円時代の水準に据え置ければ、年間250〜300万円を新NISA・特定口座で複利運用できます。',
    furusatoNote: '独身の上限目安は約24万〜25万円。複数自治体に寄付する場合は確定申告で一括処理するのが確実です。',
    whoShouldSkip: '高所得帯で株式譲渡所得や配当所得の申告分離課税・損益通算を行う場合は、税理士または確定申告ソフトでの総合試算を推奨します。',
    faq: [
      { q: '年収1,200万円で手取りはいくらですか？', a: '40歳未満・独身・東京で年間約848万円（月額平均約70.7万円）が目安です。' },
      { q: '年収1,200万円で配偶者控除は使えますか？', a: '給与所得が1,005万円（1,000万円超）となるため、配偶者控除・配偶者特別控除は適用対象外です。' },
    ],
  },
  {
    slug: '1300man',
    grossMan: 1300,
    label: '年収1,300万円',
    uniqueIntro:
      '年収1,300万円は課税所得が900万円に近づき、所得税率33%ゾーンの入口に差し掛かるレンジです。年間手取りは約905万〜910万円前後で、手取り率はついに70%を割り込みます。',
    taxBracketNote: '課税所得900万円超の部分には所得税率33%＋住民税10%＝約43.7%が課税されます。一方、厚生年金は上限固定のため社会保険料率は緩やかに低下します。',
    lifeBudgetTip: '月換算の手取りは約75.6万円。税金が年間約250万円を超えるため、税制優遇口座（新NISA・iDeCo）の満額活用が最優先タスクです。',
    furusatoNote: '独身の上限目安は約28万〜30万円。所得税率33%に上がると上限式（0.9 - 税率）の分母が小さくなり、上限額が一気に跳ね上がります。',
    whoShouldSkip: '年収1,300万円超で海外株RSUやESPPの売却益がある方は、源泉徴収なしの口座では翌年の予定納税が発生する点に注意してください。',
    faq: [
      { q: '年収1,300万円の手取りは900万円を超えますか？', a: 'はい。40歳未満・独身で約907万円、40〜64歳で約898万円前後が目安です。' },
      { q: '年収1,300万円で引かれる税金・社保の合計は？', a: '年間約393万円（うち社会保険約140万円、所得税・住民税約253万円）が目安です。' },
    ],
  },
  {
    slug: '1500man',
    grossMan: 1500,
    label: '年収1,500万円',
    uniqueIntro:
      '年収1,500万円は日本の給与所得者の上位約1〜2%にあたるエグゼクティブ層です。年間手取りは約1,015万〜1,025万円前後（手取り率約68%）となり、晴れて「手取り1,000万円」の大台を突破します。',
    taxBracketNote: '所得税率は33%ゾーン。限界税率は約43.7%に達するため、額面が100万円増えても手取り増は約53〜55万円にとどまります。',
    lifeBudgetTip: '手取り1,000万円超のレンジでは、所得税の累進負担が大きいため、法人化（マイクロ法人）の検討や新NISA夫婦合算3,600万円枠の早期充足が現実的な戦略になります。',
    furusatoNote: '独身の上限目安は約39万円前後。高額返礼品や定期便を計画的に配分し、確定申告（e-Tax）で控除漏れを防ぐのが鉄則です。',
    whoShouldSkip: '役員報酬・ストックオプション・不動産所得が混在する年収1,500万円以上の方は、税理士による個別シミュレーションが必須です。',
    faq: [
      { q: '手取り1,000万円を達成するには額面年収はいくら必要ですか？', a: '独身・40歳未満の会社員で額面年収約1,470万〜1,500万円が手取り1,000万円のラインです。' },
      { q: '年収1,500万円の月額手取りはいくらですか？', a: '賞与なしで月約85.0万円、賞与2ヶ月分ありなら毎月約72.9万円＋賞与1回約72.9万円が目安です。' },
    ],
  },
];

export interface GuideArticle {
  slug: string;
  title: string;
  shortTitle: string;
  category: string;
  readMin: number;
  updatedAt: string;
  description: string;
  lead: string;
  ctaIncome: number;
  sections: {
    heading: string;
    paragraphs: string[];
    bullets?: string[];
    table?: { headers: string[]; rows: string[][] };
  }[];
  whoShouldSkip: string;
  sources: { label: string; url: string }[];
}

export const GUIDES: GuideArticle[] = [
  {
    slug: 'tedori-keisan-shikumi',
    title: '手取りの計算式と額面から引かれる6項目【2026年】',
    shortTitle: '手取り計算の仕組みと6つの控除',
    category: '基礎知識',
    readMin: 4,
    updatedAt: '2026-04-01',
    description:
      '額面年収から手取りが決まる正確な計算ステップと、所得税・住民税・健康保険・厚生年金・介護保険・雇用保険の6項目を2026年税制改正ベースで解説。',
    lead: '会社員の手取りは「額面年収 −（社会保険料＋所得税＋住民税）」で決まります。手取り率はおおむね年収300万円で約80%、500万円で約77.6%、1,000万円で約72.5%が2026年基準の目安です。',
    ctaIncome: 500,
    sections: [
      {
        heading: '1. 手取りが決まる3ステップの計算順序',
        paragraphs: [
          '給与明細の控除はランダムに引かれているのではなく、法律で決まった順序で計算されます。最初に「社会保険料」を額面から計算し、その全額を所得から差し引いたあとに「所得税」「住民税」を算出します。',
          'つまり社会保険料が増えると、その分だけ課税所得が圧縮されるため、税金はわずかに下がる構造（社会保険料控除）になっています。',
        ],
        bullets: [
          'ステップ1：標準報酬月額・標準賞与額から社会保険料（健康保険・介護保険・厚生年金・雇用保険）を算出',
          'ステップ2：額面 − 給与所得控除 − 社会保険料 − 基礎控除・扶養控除 ＝ 課税所得',
          'ステップ3：課税所得に所得税（累進5〜45%×1.021）と住民税（一律10%＋均等割5,000円）を適用',
        ],
      },
      {
        heading: '2. 額面から天引きされる6項目の内訳一覧',
        paragraphs: [
          '日本の会社員（協会けんぽ加入・一般の事業）の給与から引かれる法定控除は次の6項目です。40歳未満の方は介護保険料が0円のため5項目になります。',
        ],
        table: {
          headers: ['控除項目', '2026年度の目安料率（本人負担）', '計算のベース'],
          rows: [
            ['健康保険料', '4.955%〜5.155%（都道府県別）', '標準報酬月額（上限139万円）・賞与'],
            ['介護保険料', '0.795%（40〜64歳のみ）', '健康保険と同じ標準報酬'],
            ['厚生年金保険料', '9.15%（全国一律）', '標準報酬月額（上限65万円）・賞与（上限150万円/回）'],
            ['雇用保険料', '0.55%（一般の事業）', '交通費を含む総支給額'],
            ['所得税（復興税込）', '5%〜45%の超過累進 × 1.021', '課税所得（基礎控除・扶養控除後）'],
            ['住民税', '所得割10% ＋ 均等割5,000円', '前年1〜12月の課税所得'],
          ],
        },
      },
      {
        heading: '3. 2025・2026年税制改正で変わった2つのポイント',
        paragraphs: [
          '従来の「103万円の壁」見直しに伴い、給与所得控除の最低保障額が55万円から65万円へ引き上げられ、所得税の基礎控除も合計所得に応じて58万円〜95万円へ拡充されました。',
          'これにより、年収200万〜600万円台の会社員を中心に年間数千円〜2万円程度の所得税軽減が発生しています。一方、住民税の基礎控除（43万円）は据え置きのため、住民税額への影響は限定的です。',
        ],
      },
    ],
    whoShouldSkip:
      '個人事業主・フリーランス（国民健康保険・国民年金・青色申告控除）および複数社から役員報酬を得ている方は、会社員向けの給与所得控除・社会保険折半ルールと大きく異なるため本ガイドの数値はそのまま適用できません。',
    sources: [
      { label: '国税庁：No.1410 給与所得控除', url: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1410.htm' },
      { label: '国税庁：No.2260 所得税の税率', url: 'https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm' },
      { label: '全国健康保険協会（協会けんぽ）：保険料率', url: 'https://www.kyoukaikenpo.or.jp/g7/cat330/sb3150/' },
    ],
  },
  {
    slug: 'shakaihoken-ryoritsu-2026',
    title: '2026年度 社会保険料の料率と上限額まとめ',
    shortTitle: '2026年 社会保険料の決まり方',
    category: '社会保険',
    readMin: 4,
    updatedAt: '2026-04-01',
    description:
      '2026年度の協会けんぽ（東京9.91%・大阪10.24%・愛知10.03%・福岡10.31%）健康保険料率、介護保険料0.795%、厚生年金の上限、雇用保険料0.55%を一覧表でわかりやすく解説。',
    lead: '会社員の控除額のうち60%〜75%を占めるのが社会保険料です。所得税と違い、社会保険料は「4〜6月の平均給与（定時決定）」と「都道府県別の健康保険料率」で1年分の負担が大きく左右されます。',
    ctaIncome: 600,
    sections: [
      {
        heading: '1. 都道府県で異なる協会けんぽ健康保険料率（2026年度）',
        paragraphs: [
          '全国健康保険協会（協会けんぽ）の健康保険料率は、都道府県ごとの医療費実績に応じて毎年3月分（4月納付分）から改定されます。労使折半のため、給与明細から引かれるのは合計料率のちょうど半分です。',
        ],
        table: {
          headers: ['都道府県', '労使合計料率', '本人負担（折半）', '年収500万円の年額目安'],
          rows: [
            ['東京', '9.91%', '4.955%', '約247,750円'],
            ['愛知', '10.03%', '5.015%', '約250,750円'],
            ['大阪', '10.24%', '5.120%', '約256,000円'],
            ['福岡', '10.31%', '5.155%', '約257,750円'],
          ],
        },
      },
      {
        heading: '2. 厚生年金と健康保険の「上限（キャップ）」を知っておく',
        paragraphs: [
          '社会保険料には標準報酬月額の上限が設定されています。厚生年金は月額65万円（賞与は1回150万円）、健康保険は月額139万円（賞与は年間累計573万円）が上限です。',
          'そのため、年収800万円〜1,000万円を超える高所得帯では厚生年金保険料が頭打ちになり、年収に占める社会保険料の割合はむしろ緩やかに低下していきます。',
        ],
      },
      {
        heading: '3. 4月〜6月の残業が1年間の手取りに与える影響',
        paragraphs: [
          '毎年9月から翌年8月までの標準報酬月額は、原則として「4月・5月・6月に支払われた給与（残業代・通勤手当含む）の3ヶ月平均」で決定されます（算定基礎届）。',
          'この3ヶ月だけ残業が極端に増えると等級が1〜2段階上がり、秋以降の手取りが毎月数千円下がるため、残業管理の観点でも重要な時期です。',
        ],
      },
    ],
    whoShouldSkip:
      '大企業の健康保険組合（組合健保）や公務員の共済組合に加入している方は、協会けんぽより本人負担率が低い（3.5%〜4.5%台など）ケースが多いため、勤務先の健保組合料率表をご確認ください。',
    sources: [
      { label: '協会けんぽ：都道府県毎の保険料額表', url: 'https://www.kyoukaikenpo.or.jp/g7/cat330/sb3150/' },
      { label: '厚生労働省：雇用保険料率について', url: 'https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html' },
    ],
  },
  {
    slug: 'nenshu-no-kabe-2026',
    title: '103万・106万・130万・160万の壁はどう変わった？2026年まとめ',
    shortTitle: '年収の壁（103万〜160万）2026年改正',
    category: '税制改正',
    readMin: 5,
    updatedAt: '2026-04-01',
    description:
      '2025〜2026年の税制改正で変わった「103万円の壁（→160万円）」と、手取り減少が実際に起きる社会保険の「106万円・130万円の壁」の違いを整理。',
    lead: 'ニュースで話題の「年収の壁」は、税金（所得税・住民税）の壁と社会保険（健康保険・厚生年金）の壁の2種類に分かれます。手取りが実際に逆転する「働き損」が起きるのは、税金ではなく社会保険の壁です。',
    ctaIncome: 400,
    sections: [
      {
        heading: '1. 2026年時点の主要な年収の壁 一覧比較',
        paragraphs: [
          '税制改正により所得税の非課税ラインは最大160万円まで引き上げられましたが、住民税や社会保険の加入基準とは連動していません。世帯の手取りを最大化するには、各ラインの性質を切り分けて判断する必要があります。',
        ],
        table: {
          headers: ['年収ライン', '何が変わるか', '手取り逆転（働き損）の有無'],
          rows: [
            ['約110万円', '住民税の所得割が発生し始める目安', 'なし（超過分のみ課税）'],
            ['106万円', '従業員51人以上企業で社会保険加入対象（週20時間以上等）', 'あり（約125万円前後まで逆転）'],
            ['130万円', '配偶者の社会保険扶養から外れ、自身で社保・国保加入', 'あり（約150〜160万円まで逆転）'],
            ['160万円', '所得税の非課税上限（基礎控除特例＋給与所得控除65万円）', 'なし（超過分のみ5%課税）'],
          ],
        },
      },
      {
        heading: '2. なぜ「社会保険の壁」だけ手取りが減るのか',
        paragraphs: [
          '所得税や住民税は「超えた部分」に対してのみ5%〜10%がかかるため、年収が増えて手取りが減ることはありません。',
          '対して106万円・130万円の社会保険の壁を超えると、収入全体に対して約14〜15%の社会保険料が一括で発生するため、年収131万円より年収129万円の方が手取りが多い逆転現象が起きます。ただし将来受け取る厚生年金が増えるメリットもあるため、長期目線での比較が重要です。',
        ],
      },
    ],
    whoShouldSkip:
      'すでに正社員として勤務先で社会保険に加入している方（年収200万円以上）には106万・130万円の壁は関係ありません。配偶者がパート勤務の場合の世帯戦略としてご活用ください。',
    sources: [
      { label: '国税庁：令和7年度税制改正による所得税の基礎控除の見直し等', url: 'https://www.nta.go.jp/users/gensen/2025kiso/index.htm' },
      { label: '厚生労働省：年収の壁・支援強化パッケージ', url: 'https://www.mhlw.go.jp/stf/taiou_001_00002.html' },
    ],
  },
  {
    slug: 'furusato-nozei-limit',
    title: 'ふるさと納税の控除上限額を年収別に計算する方法',
    shortTitle: 'ふるさと納税 控除上限の計算式',
    category: '節税・控除',
    readMin: 4,
    updatedAt: '2026-04-01',
    description:
      '自己負担2,000円で収まるふるさと納税の控除上限額の計算式と、年収300万〜1,500万円の早見目安、iDeCo・住宅ローン控除併用時の注意点を解説。',
    lead: 'ふるさと納税の控除上限額は「住民税所得割額の20%」を基準に決まります。上限を1円でも超えると超えた分が純粋な自己負担になるため、年収だけでなく扶養・iDeCo・医療費控除を織り込んだ試算が必須です。',
    ctaIncome: 500,
    sections: [
      {
        heading: '1. 控除上限額が決まる公式と年収別目安（独身・40歳未満）',
        paragraphs: [
          'ふるさと納税の特例控除額は、住民税所得割額の20%が上限です。したがって上限目安は「住民税所得割額 × 20% ÷（90% − 所得税率×1.021）＋ 2,000円」で計算できます。',
        ],
        table: {
          headers: ['額面年収', '独身（40歳未満）上限目安', '配偶者あり 上限目安'],
          rows: [
            ['300万円', '約28,000円', '約19,000円'],
            ['400万円', '約42,000円', '約33,000円'],
            ['500万円', '約61,000円', '約49,000円'],
            ['600万円', '約78,000円', '約69,000円'],
            ['800万円', '約132,000円', '約121,000円'],
            ['1,000万円', '約180,000円', '約169,000円'],
          ],
        },
      },
      {
        heading: '2. 上限が下がる3つの見落としパターン',
        paragraphs: [
          '早見表どおりに寄付して上限オーバーになる原因の多くは、他の所得控除との併用です。以下の控除を使う年は、上限目安から10〜15%ほど安全マージンを取って寄付するのが鉄則です。',
        ],
        bullets: [
          'iDeCo（個人型確定拠出年金）を拠出している（課税所得が減るため上限が数千円〜2万円低下）',
          '高額な医療費控除を確定申告する予定がある',
          '住宅ローン控除の初年度、または住民税からも引き切れないほど住宅ローン控除額が大きい',
        ],
      },
    ],
    whoShouldSkip:
      'ワンストップ特例申請書を提出した後に医療費控除などで確定申告を行うと、ワンストップ申請は自動的に無効になります。確定申告書に必ず全寄付分を再記載してください。',
    sources: [
      { label: '総務省：ふるさと納税ポータルサイト（控除の仕組み）', url: 'https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/mechanism/deduction.html' },
    ],
  },
  {
    slug: 'bonus-tedori-keisan',
    title: '賞与（ボーナス）の手取りはなぜ少ない？計算式と対処法',
    shortTitle: '賞与（ボーナス）の手取り計算',
    category: '給与明細',
    readMin: 4,
    updatedAt: '2026-04-01',
    description:
      'ボーナスから住民税は引かれないのに手取りが7〜8割に減る理由を2026年基準で解説。前月給与で決まる賞与の源泉所得税率と社会保険料の計算式、年末調整での還付の仕組み。',
    lead: '賞与（ボーナス）の明細を見ると「住民税が0円なのに手取りが少ない」と感じることがあります。原因は、賞与にも毎月と同じ社会保険料率がかかり、さらに前月の給与額に応じた源泉所得税率が一括適用されるためです。',
    ctaIncome: 500,
    sections: [
      {
        heading: '1. 賞与から引かれる4つの項目（住民税は引かれない）',
        paragraphs: [
          '賞与から天引きされるのは「健康保険」「介護保険（40歳以上）」「厚生年金」「雇用保険」「所得税」です。住民税は毎月の給与から12分割で天引きされるため、賞与からは差し引かれません。',
          'それでも額面50万円の賞与なら、社会保険料で約7.5万円、所得税で約3〜5万円が引かれ、手取りは約37〜39万円（約75〜78%）になります。',
        ],
      },
      {
        heading: '2. 賞与の所得税は「前月の社会保険料控除後の給与」で決まる',
        paragraphs: [
          '賞与の源泉所得税は、国税庁の「賞与に対する源泉徴収税額の算出率の表」を使います。賞与支給月の「前月」に残業代が多かった場合、通常より高い税率が適用され、一時的に手取りが少なくなります。',
          'ただし、引きすぎた所得税は12月の年末調整で全額精算・還付されるため、年間トータルの税負担が増えるわけではありません。',
        ],
      },
    ],
    whoShouldSkip:
      '年俸制（12分割・賞与なし）の方は賞与の源泉計算は発生しません。本サイトのシミュレーターでは「賞与なし」を選択してご確認ください。',
    sources: [
      { label: '国税庁：賞与に対する源泉徴収税額の算出率の表', url: 'https://www.nta.go.jp/publication/pamph/gensen/zeigakuhyo2025/01.htm' },
    ],
  },
  {
    slug: 'ideco-nisa-tedori-up',
    title: 'iDeCo・新NISA・各種控除で実質手取りを増やすチェックリスト',
    shortTitle: '実質手取りを増やす節税・資産形成',
    category: '資産形成',
    readMin: 4,
    updatedAt: '2026-04-01',
    description:
      '会社員が合法的かつ確実に税金負担を抑え、実質手取りを最大化するためのふるさと納税・新NISA・iDeCo・医療費控除の優先順位と2026年税制改正の活用ポイントを解説。',
    lead: '会社員は経費計上ができない分、「所得控除」と「非課税投資枠」を使い切るかどうかで年間数万〜十数万円の実質手取りが変わります。年収帯に応じた優先順位を明確にすることが重要です。',
    ctaIncome: 600,
    sections: [
      {
        heading: '1. 会社員が使える3大制度の優先順位',
        paragraphs: [
          '手取りの増加（節税）と将来の資産形成を両立するには、流動性と節税リターンのバランスを見て順番に枠を埋めるのが最も合理的です。',
        ],
        table: {
          headers: ['優先度', '制度', '向いている年収帯', '主なメリット'],
          rows: [
            ['1', 'ふるさと納税', '年収300万円〜', '実質2,000円負担で食費・日用品を圧縮'],
            ['2', '新NISA（つみたて投資枠）', '全年収帯', 'いつでも売却可能＋運用益が恒久非課税'],
            ['3', 'iDeCo / 企業型DC', '年収500万円〜（特に650万円超）', '掛金全額が所得控除（限界税率20〜43%の即時節税）'],
          ],
        },
      },
      {
        heading: '2. 年末調整・確定申告で漏れやすい控除チェック',
        paragraphs: [
          '生命保険料控除（最大12万円）や地震保険料控除は年末調整で手続きできますが、年間10万円（または所得の5%）を超えた医療費控除・セルフメディケーション税制は確定申告が必要です。',
          'また、副業の雑所得・事業所得が年間20万円を超える場合は確定申告が義務となるため、会計ソフトで経費を正確に記録しておくことが手取り防衛につながります。',
        ],
      },
    ],
    whoShouldSkip:
      'iDeCoは原則60歳まで引き出せないため、直近3〜5年以内に住宅頭金・結婚・教育資金など大きな支出予定があり生活防衛資金が不足している方は、先に新NISAと現金預金を優先してください。',
    sources: [
      { label: '金融庁：NISA特設ウェブサイト', url: 'https://www.fsa.go.jp/policy/nisa2/' },
      { label: 'iDeCo公式サイト（国民年金基金連合会）', url: 'https://www.ideco-koushiki.jp/' },
    ],
  },
];

export function getSalaryTierBySlug(slug: string): SalaryTierMeta | undefined {
  return SALARY_TIERS.find((t) => t.slug === slug);
}

export function getGuideBySlug(slug: string): GuideArticle | undefined {
  return GUIDES.find((g) => g.slug === slug);
}
