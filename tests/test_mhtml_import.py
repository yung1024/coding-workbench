"""Import contract tests: run with a Python environment containing lxml."""
import base64
import hashlib
import importlib.util
import json
from email.mime.multipart import MIMEMultipart
from email.mime.base import MIMEBase
from email import encoders
from pathlib import Path
import tempfile
import unittest

MODULE = Path(__file__).resolve().parents[1]/'scripts/build-mhtml-viewer.py'
spec=importlib.util.spec_from_file_location('mhtml_import',MODULE)
importer=importlib.util.module_from_spec(spec);spec.loader.exec_module(importer)


class ImportTests(unittest.TestCase):
    def sample(self,directory,duplicate=False,deferred=False):
        envelope=MIMEMultipart('related')
        markup='<html><head><meta charset="UTF-8"><link rel="stylesheet" href="cid:style"></head><body><main><h2>Vocabulary</h2><p>English <span class="immersive-translate-target-wrapper">中文证据</span></p><img src="image.png"><script>throw Error("source script")</script><form action="https://example.com/submit"><button onclick="alert(1)">原按钮</button></form>' + ('<h2>Vocabulary</h2>' if duplicate else '') + '</main></body></html>'
        if deferred:
            markup=markup.replace('class="immersive-translate-target-wrapper"','class="immersive-translate-target-wrapper" data-imt-deferred-display="" style="color:green; display: none !important; font-weight:400"')
            markup=markup.replace('</main>','<p id="source-hidden" style="display:none">原站隐藏内容</p><p class="immersive-translate-target-wrapper" id="translation-unmarked" style="display:none">未标为延迟显示</p></main>')
        for kind,location,cid,payload in [
            ('text/html','https://example.com/page.html',None,markup.encode()),
            ('text/css','https://example.com/style.css','style',b'main{background-image:url(image.png)}'),
            ('image/png','https://example.com/image.png',None,base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='))]:
            part=MIMEBase(*kind.split('/'));part['Content-Location']=location
            if cid:part['Content-ID']='<'+cid+'>'
            part.set_payload(payload);encoders.encode_base64(part);envelope.attach(part)
        source=directory/'source.mhtml';source.write_bytes(envelope.as_bytes())
        manifest={'evidence':'EXAMPLE','sourceUrl':'https://example.com/page.html','anchors':[{'id':'vocabulary','tag':'h2','text':'Vocabulary'}]}
        variant={'sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'snapshotId':'example-dual'}
        return source,manifest,variant

    def test_charsetless_html_and_cid_relative_resources_remain_offline(self):
        with tempfile.TemporaryDirectory() as temp:
            directory=Path(temp);source,manifest,variant=self.sample(directory);output=directory/'view.html'
            report=importer.build(source,output,manifest,variant,'/* controlled bridge */')
            text=output.read_text()
            self.assertIn('中文证据',text);self.assertEqual(report['translationNodes'],1)
            self.assertEqual(report['unavailableResources'],[]);self.assertTrue(report['mainTextPreserved'])
            self.assertIn('data:image/png;base64,',text);self.assertNotIn('source script',text)
            self.assertNotIn('onclick=',text);self.assertNotIn('<form',text)

    def test_original_derivative_removes_only_translation_and_preserves_raw_source(self):
        with tempfile.TemporaryDirectory() as temp:
            directory=Path(temp);source,manifest,variant=self.sample(directory);output=directory/'view.html'
            original=source.read_bytes();variant['withoutTranslation']=True
            report=importer.build(source,output,manifest,variant,'/* controlled bridge */')
            document=importer.html.fromstring(output.read_bytes())
            self.assertNotIn('中文证据',importer.readable_text(document))
            self.assertIn('English',importer.readable_text(document))
            self.assertTrue(report['displayTextPreserved'])
            self.assertEqual(report['translationNodes'],0)
            self.assertEqual(source.read_bytes(),original)

    def test_wrong_source_hash_never_creates_output(self):
        with tempfile.TemporaryDirectory() as temp:
            directory=Path(temp);source,manifest,variant=self.sample(directory);output=directory/'view.html'
            variant['sha256']='0'*64
            with self.assertRaises(ValueError):importer.build(source,output,manifest,variant,'')
            self.assertFalse(output.exists())

    def test_completed_deferred_translations_show_without_source_scripts(self):
        with tempfile.TemporaryDirectory() as temp:
            directory=Path(temp);source,manifest,variant=self.sample(directory,deferred=True);output=directory/'view.html'
            original=source.read_bytes()
            report=importer.build(source,output,manifest,variant,'/* controlled bridge */')
            document=importer.html.fromstring(output.read_bytes())
            shown=document.xpath('//*[@data-bc-original-translation-style]')[0]
            self.assertEqual(shown.text_content(),'中文证据')
            self.assertNotIn('display',shown.get('style',''))
            self.assertIn('color:green',shown.get('style',''))
            self.assertNotIn('data-imt-deferred-display',shown.attrib)
            self.assertEqual(document.get_element_by_id('source-hidden').get('style'),'display:none')
            self.assertEqual(document.get_element_by_id('translation-unmarked').get('style'),'display:none')
            self.assertEqual(report['deferredTranslationsRevealed'],1)
            self.assertTrue(report['mainTextPreserved'])
            self.assertEqual(source.read_bytes(),original)

    def test_ambiguous_heading_is_a_mapping_error(self):
        with tempfile.TemporaryDirectory() as temp:
            directory=Path(temp);source,manifest,variant=self.sample(directory,True);output=directory/'view.html'
            with self.assertRaises(ValueError):importer.build(source,output,manifest,variant,'')
            self.assertFalse(output.exists())

    def test_correction_requires_matching_english_and_preserves_inline_image(self):
        document=importer.html.fromstring('<main><p>Original meaning <span class="immersive-translate-target-wrapper">误译<img src="data:image/png;base64,AA=="></span></p></main>')
        correction={'id':'term','english':'Original meaning','before':'误译','after':'校订译文'}
        with self.assertRaises(ValueError):importer.correct_translations(document,[{**correction,'english':'Different meaning'}])
        importer.correct_translations(document,[correction])
        self.assertEqual(importer.readable_text(document,without_translation=True),'Original meaning')
        self.assertEqual(len(document.xpath('.//img')),1)
        self.assertEqual(document.xpath('.//img')[0].get('src'),'data:image/png;base64,AA==')
        self.assertEqual(importer.readable_text(document),'Original meaning 校订译文')

    def test_image_supplement_requires_unchanged_archive_fingerprint(self):
        with tempfile.TemporaryDirectory() as temp:
            directory=Path(temp);source,manifest,variant=self.sample(directory);output=directory/'view.html'
            manifest['resourceSupplements']=[{'source':source.name,'sha256':'0'*64}]
            with self.assertRaisesRegex(ValueError,'补图原件指纹不符'):
                importer.build(source,output,manifest,variant,'')
            self.assertFalse(output.exists())

    def test_same_url_images_with_different_bytes_stop_import(self):
        with tempfile.TemporaryDirectory() as temp:
            directory=Path(temp);source,manifest,variant=self.sample(directory);output=directory/'view.html'
            original=source.read_bytes()
            envelope=importer.BytesParser(policy=importer.policy.default).parsebytes(original)
            image=next(p for p in envelope.walk() if p.get_content_type()=='image/png')
            image.set_payload(base64.b64encode(b'conflicting-image').decode())
            extra=directory/'extra.mhtml';extra.write_bytes(envelope.as_bytes())
            manifest['resourceSupplements']=[{'source':extra.name,'sha256':hashlib.sha256(extra.read_bytes()).hexdigest()}]
            with self.assertRaisesRegex(ValueError,'同URL补图字节冲突'):
                importer.build(source,output,manifest,variant,'')
            self.assertEqual(source.read_bytes(),original)
            self.assertFalse(output.exists())


if __name__=='__main__':unittest.main()
