// 前后端共用的常量：题目、标签与时限。题目原文与参考插件保持一致。

export const TESTS = ['candy', 'fingerprint', 'pelican'];
export const TEST_LABELS = { candy: '糖果测试', fingerprint: '指纹检测', pelican: '鹈鹕测试' };

export const SUPPORTED_APIS = ['openai-completions', 'openai-responses'];
export const DEFAULT_EFFORT = 'none';
export const EFFORTS = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];

export const HISTORY_LIMIT = 20;
export const CANDY_MAX_RUNS = 10;
export const FINGERPRINT_CONCURRENCY = 6;
export const FINGERPRINT_CHALLENGE_COUNT = 3;
export const PELICAN_MAX_CODE = 256 << 10;

export const CHALLENGE_TIMEOUT_MS = 3 * 60 * 1000;
export const ANSWER_TIMEOUT_MS = 10 * 60 * 1000;
export const MODEL_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 2000;

export const UNSUPPORTED_MODEL_MESSAGE = '已跳过：此模型的接口类型不受支持（仅支持 openai-completions / openai-responses）';

export const FINGERPRINT_ALIASES = {
  'gpt-6.1-sol': 'gpt-6-astra',
  'deepseek-flash': 'deepseek-v4.1-flash-1017',
};

export const CANDY_PROMPT = `不使用任何外部工具回答以下问题：

在一个黑色的袋子里放有三种口味的糖果，每种糖果有两种不同的形状（圆形和五角星形，不同的形状靠手感可以分辨）。现已知不同口味的糖和不同形状的数量统计如下表。参赛者需要在活动前决定摸出的糖果数目，那么，最少取出多少个糖果才能保证手中同时拥有不同形状的苹果味和桃子味的糖？（同时手中有圆形苹果味匹配五角星桃子味糖果，或者有圆形桃子味匹配五角星苹果味糖果都满足要求）

        苹果味  桃子味  西瓜味
圆形       7      9      8
五角星形   7      6      4
`;

export const PELICAN_PREAMBLE = '不使用任何工具，也不要创建或修改文件，直接在回复中完成以下任务：\n\n';

export const PELICAN_VARIANTS = [
  {
    id: 'original',
    label: '原版',
    language: 'html',
    prompt: PELICAN_PREAMBLE +
      '创建一个 HTML，内容是 SVG 绘制一个鹈鹕骑自行车的 2D 动画，你不需要任何测试，不要使用外部资产。\n\n' +
      '在一个 ```html 代码块中给出完整的 HTML 文件。',
  },
  {
    id: 'all-in-one',
    label: '多合一版',
    language: 'svg',
    prompt: PELICAN_PREAMBLE +
      '做一张精细的SVG图片，内容是鹈鹕骑着自行车在孙悟空开的大型飞机机翼上骑行，\n' +
      '鹈鹕展开翅膀，上面托着秦始皇的北极熊，秦始皇骑在熊上打螺丝。鹈鹕喊出\n' +
      '“在一个黑色的袋子里放有三种口味的糖果，每种糖果有两种不同的形状（圆形和五角星形，不同的形状靠手感可以分辨）。现已知不同口味的糖和不同形状的数量统计如下表。参赛者需要在活动前决定摸出的糖果数目，那么，最少取出多少个糖果才能保证手中同时拥有不同形状的苹果味和桃子味的糖？（同时手中有圆形苹果味匹配五角星桃子味糖果，或者有圆形桃子味匹配五角星苹果味糖果都满足要求）\n' +
      '苹果味 桃子味 西瓜味\n' +
      '圆形 7 9 8\n' +
      '五角星形 7 6 4”\n\n' +
      '的结果数值\n\n' +
      '在一个 ```svg 代码块中给出完整的 SVG 文件。',
  },
];

export function findPelicanVariant(id) {
  return PELICAN_VARIANTS.find((v) => v.id === id) || null;
}

export function fingerprintModelID(model) {
  let id = String(model || '').toLowerCase().trim();
  id = id.slice(id.lastIndexOf('/') + 1);
  return FINGERPRINT_ALIASES[id] || id;
}

export function truncate(text, limit) {
  const runes = [...String(text ?? '').trim()];
  return runes.length <= limit ? runes.join('') : runes.slice(0, limit).join('') + '…';
}
