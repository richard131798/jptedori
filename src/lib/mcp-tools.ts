import type { McpToolDef } from '@mf/core/mcp';
import { SITE } from '../config/site';
import {
  calculateTedori,
  formatMan,
  formatYen,
  getSalaryTierBySlug,
  SALARY_TIERS,
  type AgeGroup,
  type BonusMonths,
  type DependentsType,
  type PrefectureKey,
} from '../data/tedori';

export const SITE_MCP_QUERIES: string[] = [
  'Calculate 2026 Japanese take-home pay (手取り) for a 500万円 salary in Tokyo',
  'Look up 2026 Japan salary tier breakdown for 800万円 including social insurance and tax',
  'Estimate Furusato Nozei (ふるさと納税) deduction limit for a Japanese employee',
];

export const SITE_MCP_TOOLS: McpToolDef[] = [
  {
    name: 'calculate_jp_tedori',
    title: 'Calculate 2026 Japanese Take-Home Pay (手取り計算)',
    description:
      'Computes 2026–2027 Japanese annual and monthly take-home pay, income tax, resident tax, health/nursing/pension/employment social insurance, and Furusato Nozei limit for a salaried employee.',
    inputSchema: {
      type: 'object',
      properties: {
        grossMan: {
          type: 'number',
          description: 'Annual gross salary in 万円 (200 to 2000, step 10). Example: 500 for 5,000,000 JPY.',
          minimum: 200,
          maximum: 2000,
        },
        ageGroup: {
          type: 'string',
          enum: ['u40', '40to64'],
          description: 'u40 (under 40, no nursing care insurance) or 40to64 (includes 0.795% nursing care insurance).',
        },
        dependents: {
          type: 'string',
          enum: ['none', 'spouse', 'two'],
          description: 'Dependents status: none (扶養なし), spouse (配偶者あり), or two (扶養2名).',
        },
        bonusMonths: {
          type: 'number',
          enum: [0, 2, 4],
          description: 'Bonus months included in annual gross: 0, 2, or 4.',
        },
        prefecture: {
          type: 'string',
          enum: ['tokyo', 'osaka', 'aichi', 'fukuoka'],
          description: 'Kyokai Kenpo prefecture rate preset.',
        },
      },
      required: ['grossMan'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: (args) => {
      const res = calculateTedori({
        grossMan: Number(args.grossMan ?? 500),
        ageGroup: (args.ageGroup as AgeGroup) || 'u40',
        dependents: (args.dependents as DependentsType) || 'none',
        bonusMonths: (Number(args.bonusMonths ?? 2) as BonusMonths),
        prefecture: (args.prefecture as PrefectureKey) || 'tokyo',
      });
      return {
        ...res,
        formatted: {
          annualNet: formatMan(res.annualNet),
          monthlyNetRegular: formatMan(res.monthlyNetRegular),
          furusatoLimit: formatYen(res.furusatoLimit),
        },
        calculatorUrl: `${SITE.url}/?income=${res.grossMan}`,
      };
    },
  },
  {
    name: 'lookup_salary_tier',
    title: 'Lookup Japanese Salary Tier Reference (年収別手取り参照)',
    description:
      'Returns the pre-verified 2026 Japanese take-home pay breakdown, tax bracket note, and dedicated reference page URL for any of the 20 salary tiers (200man to 1500man).',
    inputSchema: {
      type: 'object',
      properties: {
        slug: {
          type: 'string',
          description: 'Tier slug such as 300man, 500man, 800man, 1000man, 1500man. Omit to list all 20 tiers.',
        },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: (args) => {
      const slug = String(args.slug || '').trim().toLowerCase();
      if (!slug) {
        return {
          totalTiers: SALARY_TIERS.length,
          tiers: SALARY_TIERS.map((t) => {
            const b = calculateTedori({ grossMan: t.grossMan });
            return {
              slug: t.slug,
              label: t.label,
              annualNetYen: b.annualNet,
              takeHomeRatePct: b.takeHomeRate,
              url: `${SITE.url}/salary/${t.slug}/`,
            };
          }),
        };
      }
      const tier = getSalaryTierBySlug(slug);
      if (!tier) {
        return {
          error: `Tier '${slug}' not found.`,
          availableSlugs: SALARY_TIERS.map((t) => t.slug),
        };
      }
      const base = calculateTedori({ grossMan: tier.grossMan });
      const age40 = calculateTedori({ grossMan: tier.grossMan, ageGroup: '40to64' });
      const spouse = calculateTedori({ grossMan: tier.grossMan, dependents: 'spouse' });
      return {
        slug: tier.slug,
        label: tier.label,
        url: `${SITE.url}/salary/${tier.slug}/`,
        summary: tier.uniqueIntro,
        taxBracketNote: tier.taxBracketNote,
        u40Single: base,
        age40to64Single: age40,
        u40Spouse: spouse,
      };
    },
  },
  {
    name: 'estimate_furusato_limit',
    title: 'Estimate Furusato Nozei Limit (ふるさと納税 控除上限目安)',
    description:
      'Estimates the 2026 Furusato Nozei (ふるさと納税) tax-deductible donation ceiling (with 2,000 JPY self-burden) based on annual gross salary, age group, and dependents.',
    inputSchema: {
      type: 'object',
      properties: {
        grossMan: {
          type: 'number',
          description: 'Annual gross salary in 万円 (200 to 2000).',
          minimum: 200,
          maximum: 2000,
        },
        ageGroup: {
          type: 'string',
          enum: ['u40', '40to64'],
        },
        dependents: {
          type: 'string',
          enum: ['none', 'spouse', 'two'],
        },
      },
      required: ['grossMan'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: (args) => {
      const res = calculateTedori({
        grossMan: Number(args.grossMan ?? 500),
        ageGroup: (args.ageGroup as AgeGroup) || 'u40',
        dependents: (args.dependents as DependentsType) || 'none',
        bonusMonths: 2,
        prefecture: 'tokyo',
      });
      return {
        grossMan: res.grossMan,
        furusatoLimitYen: res.furusatoLimit,
        furusatoLimitFormatted: formatYen(res.furusatoLimit),
        marginalIncomeTaxRatePct: res.marginalIncomeTaxRatePct,
        residentTaxYen: res.residentTax,
        note: 'iDeCo・住宅ローン控除・医療費控除を併用する場合は上限が下がるため10〜15%の安全マージンを推奨します。',
        guideUrl: `${SITE.url}/guides/furusato-nozei-limit/`,
      };
    },
  },
];
