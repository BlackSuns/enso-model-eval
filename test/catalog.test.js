import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCatalog, publicModel, settingsPathFromDataDir, selectedItems } from '../src/main/catalog.js';

const settings = {
  state: {
    agent: {
      providers: [
        {
          id: 'p1', name: 'CPA', api: 'openai-responses', apiKey: 'secret', baseUrl: 'https://cpa.example/v1',
          models: [
            { id: 'gpt-6.1-sol', enabled: true },
            { id: 'gpt-image-2', enabled: true },
            { id: 'disabled-model', enabled: false },
            { id: 'gpt-6.1-sol', enabled: true },
          ],
        },
        {
          name: 'magpie', api: 'openai-completions', apiKey: 'k2', baseUrl: 'http://127.0.0.1:3425/v1',
          models: [{ id: 'deepseek-flash' }],
        },
        { name: 'other', api: 'anthropic', baseUrl: 'https://x.example', models: [{ id: 'claude-x' }] },
      ],
    },
  },
};

test('解析嵌套 providers：跳过 image/停用/重复，标记不支持接口', () => {
  const models = parseCatalog(settings);
  assert.deepEqual(models.map((m) => m.key), ['p1::gpt-6.1-sol', 'magpie::deepseek-flash', 'other::claude-x']);
  assert.equal(models[0].supported, true);
  assert.equal(models[0].apiKey, 'secret');
  assert.equal(models[2].supported, false);
});

test('视图目录不含密钥与地址', () => {
  const pub = publicModel(parseCatalog(settings)[0]);
  assert.equal(pub.apiKey, undefined);
  assert.equal(pub.baseUrl, undefined);
  assert.equal(pub.modelId, 'gpt-6.1-sol');
});

test('settings 路径由 dataDir 推导', () => {
  const path = settingsPathFromDataDir('C:\\data\\enso-code\\extension-plugins\\data\\dev.blacksuns.modeleval');
  assert.match(path.replace(/\\/g, '/'), /enso-code\/settings\.json$/);
});

test('selectedItems 按 key 或 all', () => {
  const items = [{ key: 'a' }, { key: 'b' }];
  assert.deepEqual(selectedItems(items, ['b'], false).map((i) => i.key), ['b']);
  assert.equal(selectedItems(items, [], true).length, 2);
});
