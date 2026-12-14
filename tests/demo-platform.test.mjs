import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {args,evaluate,loadPlatform,projectRoot} from '../scripts/platform-tools.mjs';

const schema=evaluate(projectRoot,'assets/platform-schema.js','BC_PLATFORM_SCHEMA');
const plain=x=>JSON.parse(JSON.stringify(x));
const sha=x=>createHash('sha256').update(x).digest('hex');
const catalog=evaluate(projectRoot,'platforms/catalog.js','BC_PLATFORM_CATALOG');
const demo=loadPlatform(projectRoot,'DEMO-01');

test('目录默认指向唯一示例案例，且不含任何原项目平台',()=>{
  assert.equal(catalog.defaultPlatform,'DEMO-01');
  assert.deepEqual(plain(catalog.entries.map(x=>x.id)),['DEMO-01']);
  assert.equal(catalog.entries[0].status,'ready');
});

test('DEMO-01 完整通过 validateBundle，材料数量与变量覆盖一致',()=>{
  assert.equal(schema.validateConfig(demo.config).length,0);
  assert.equal(schema.validateBundle(demo.config,demo.data).length,0);
  assert.equal(demo.data.batch.objectId,'DEMO-01');
  assert.equal(demo.data.batch.materialCount,demo.data.batch.evidence.length);
  assert.equal(demo.data.batch.evidence.length,2);
  assert.equal(demo.data.manual.variables.length,4);
  assert.deepEqual(plain(demo.data.manual.domains.map(d=>d.id)),['D1','D2']);
  for(const v of demo.data.manual.variables){
    const point=demo.data.reading.points[v.id];
    assert.ok(point&&Array.isArray(point.targets),v.id);
    assert.ok(point.primary,v.id+' 应有固定首读');
    assert.ok(point.targets.some(t=>t.evidenceId===point.primary.evidenceId),v.id+' 首读须列入目标');
  }
  assert.equal(schema.validateBundle(demo.config,{...demo.data,batch:{...demo.data.batch,records:{}}}).some(x=>x.includes('编码结果字段')),true);
});

test('两份示例材料可本地加载且指纹与标注副件一致',()=>{
  const sources=evaluate(projectRoot,'assets/annotation-sources.js','BC_ANNOTATION_SOURCES');
  for(const e of demo.data.batch.evidence){
    for(const a of e.assets){
      const raw=fs.readFileSync(path.join(projectRoot,a.path));
      assert.ok(raw.length>200,a.path+' 内容过短');
      assert.equal(sha(raw),sources.sources[a.path]);
      const viewer=sources.viewers[a.path];
      assert.ok(viewer&&fs.existsSync(path.join(projectRoot,viewer)),a.path+' 缺少标注副件');
      const html=fs.readFileSync(path.join(projectRoot,viewer),'utf8');
      assert.match(html,/connect-src 'none'/);
      assert.doesNotMatch(html,/<script[^>]+src=/);
    }
  }
});

test('空白模板通过 validateConfig 且手册链接为通用手册',()=>{
  const template=evaluate(projectRoot,'platforms/_template/config.js','BC_PLATFORM_CONFIG');
  assert.equal(template.status,'materials-pending');
  assert.equal(schema.validateConfig(template).length,0);
  assert.equal(template.manualLinks.html,'rules/handbook.html');
  assert.equal(template.manualLinks.original,'rules/handbook-source.txt');
});

test('create-platform.mjs 能按当前量规生成空白平台且通过校验',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bc-template-test-'));
  try{
    for(const file of ['assets/platform-schema.js','assets/record-identity.js','data/manual.js','data/manual-labels.js','platforms/catalog.js','platforms/_template/config.js','platforms/DEMO-01/config.js']){
      const target=path.join(tmp,file);fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.copyFileSync(path.join(projectRoot,file),target);
    }
    const result=spawnSync(process.execPath,[path.join(projectRoot,'scripts/create-platform.mjs'),'--root',tmp,'--id','TEST-CASE','--title','测试案例'],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    const config=evaluate(tmp,'platforms/TEST-CASE/config.js','BC_PLATFORM_CONFIG');
    assert.equal(config.status,'materials-pending');
    assert.equal(schema.validateConfig(config).length,0);
    const reading=evaluate(tmp,config.files.reading,'BC_READING_MAP');
    const manual=evaluate(tmp,config.files.manual,'BC_MANUAL');
    for(const v of manual.variables){
      assert.equal(reading.points[v.id].unresolved,true);
      assert.deepEqual(plain(reading.points[v.id].targets),[]);
    }
    const updated=evaluate(tmp,'platforms/catalog.js','BC_PLATFORM_CATALOG');
    assert.ok(updated.entries.some(x=>x.id==='TEST-CASE'&&x.status==='materials-pending'));
  } finally {fs.rmSync(tmp,{recursive:true,force:true});}
});
