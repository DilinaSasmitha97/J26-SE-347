import unittest
import sqlite3
from unittest.mock import patch
import main
import read_catalog
from engine_settings import DEFAULTS, EngineSettings, effective


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.addCleanup(self.conn.close)
        self.conn.executescript("""
            CREATE TABLE jobs (tenant_id INT, id INT, title TEXT, secret TEXT, PRIMARY KEY(tenant_id,id));
            CREATE TABLE staff (tenant_id INT, job INT, FOREIGN KEY(tenant_id,job) REFERENCES jobs(tenant_id,id));
            CREATE TABLE other (name TEXT);
        """)

    def catalog(self, cache=True):
        return read_catalog.load(self.conn, "sqlite", ["staff","jobs"], ["jobs.secret"], cache)

    def run_draft(self, outputs, **settings):
        catalog, status = self.catalog()
        with patch("llm.call_llm", side_effect=[(sql,{}) for sql in outputs]) as model:
            sql, stats = main.translate("staff jobs this month", catalog.render(catalog.tables, False),
                db_conn=self.conn, catalog=catalog, cache_status=status,
                settings=effective(EngineSettings(**settings)), use_exemplars=False,
                business_context={"terminology":{"jobs":"job positions"}},
                value_matches=[{"table":"jobs","column":"title","value":"Director"}])
        return sql, stats, [c.args[0] for c in model.call_args_list]

    def test_metadata(self):
        catalog,_ = self.catalog()
        self.assertEqual(self.catalog()[1], "Hit")
        self.assertEqual(self.catalog(False)[1], "Bypassed")
        compact = catalog.render(catalog.tables, True)
        self.assertIn("FK tenant_id,job->jobs(tenant_id,id)",compact)
        self.assertNotIn("secret",compact)
        self.assertNotIn("other",compact)
        self.conn.execute("ALTER TABLE staff ADD COLUMN added INT")
        self.assertIn("added", self.catalog()[0].tables["staff"]["columns"])

    def test_switches(self):
        _, stats, prompts = self.run_draft(["SELECT * FROM staff"])
        self.assertIn("Director",prompts[0])
        self.assertIn("staff.tenant_id = jobs.tenant_id AND staff.job = jobs.id",prompts[0])
        self.assertEqual(stats["tables_sent"],2)
        self.assertIn("[jobs]",prompts[0])
        self.assertIn("Current date",prompts[0])
        self.assertIn("job positions",prompts[0])
        _, _, prompts = self.run_draft(["SELECT * FROM staff"], compression=False, grounding=False,
            dynamicDate=False, businessContext=False, ranking=False, relationships=False)
        self.assertIn("CREATE TABLE jobs",prompts[0])
        for s in ("Director","Current date","job positions","Foreign keys:", "secret"):
            self.assertNotIn(s,prompts[0])

    def test_enhanced_labels_reach_initial_and_retry_prompts(self):
        catalog,status = self.catalog()
        with patch("reviewer.request", return_value=('{"verdict":"pass"}', {})), patch("llm.call_llm", side_effect=[("SELECT bad FROM jobs",{}),("SELECT COUNT(*) FROM jobs WHERE title='Lead Data Engineer'",{})]) as model:
            main.translate("Count Lead Data Eng",catalog.render(catalog.tables,False),
                db_conn=self.conn,catalog=catalog,cache_status=status,
                settings=effective(EngineSettings(enhancedAccuracy=True)),
                value_matches=[{"table":"jobs","column":"title","source":"Lead Data Eng",
                                "value":"Lead Data Engineer","mode":"expanded"}])
        self.assertEqual(model.call_count,2)
        for call in model.call_args_list:
            self.assertIn("Lead Data Engineer",call.args[0])
            self.assertIn("Resolved filter values",call.args[0])
        self.assertFalse(EngineSettings().enhancedAccuracy)

    def test_validation_modes(self):
        wrong = "SELECT j.bad FROM jobs j"
        fixed = "SELECT title FROM jobs"
        sql, stats, prompts = self.run_draft([wrong],validation=False)
        self.assertIsNone(stats["is_valid"])
        self.assertEqual(stats["validation_status"],"Not checked")
        sql, stats, prompts = self.run_draft([wrong],refinement=False)
        self.assertFalse(stats["is_valid"])
        self.assertEqual(len(prompts),1)
        sql, stats, prompts = self.run_draft([wrong,fixed])
        self.assertTrue(stats["is_valid"])
        self.assertEqual(sql,fixed)
        self.assertIn("Supplemental Database Tables",prompts[1])
        self.assertNotIn("secret",prompts[1])
        sql, stats, prompts = self.run_draft([wrong,wrong],inspection=False,maxRetries=1)
        self.assertNotIn("Supplemental Database Tables",prompts[1])
        self.assertFalse(stats["is_valid"])
        self.assertEqual(stats["refinement_attempts"],1)

    def test_tool_scope_and_forced_discovery(self):
        from schema_discovery import Discovery
        from unittest.mock import MagicMock
        from types import SimpleNamespace as Obj
        from read_catalog import Catalog
        catalog,status = self.catalog()
        catalog = Catalog({**catalog.tables, "wide": {"columns":{f"column_{i}":"TEXT" for i in range(1200)},"keys":[]}})
        schema = catalog.render(catalog.tables, True)
        for enabled in (False,True):
            discovery = Discovery(catalog,list(catalog.tables),schema,enabled)
            discovery.window, discovery.output = 8192, 2048
            discovery.provider = "openrouter"
            self.assertNotIn("secret",discovery.lookup("describe_table",'{"table":"jobs"}'))
            self.assertEqual(discovery.lookup("describe_table",'{"table":"other"}'),"No matching metadata.")
            self.assertIn("staff.tenant_id",discovery.lookup("get_relationships",'{"table":"jobs"}'))
            self.assertIn("More results",discovery.lookup("search_schema",'{"query":"column"}'))
            self.assertEqual(discovery.lookup("run_sql","{}"),"Invalid schema request.")
            client = MagicMock()
            client.with_options.return_value = client
            def response(content,calls):
                msg = Obj(content=content,tool_calls=calls)
                return Obj(choices=[Obj(message=msg,finish_reason="stop")],
                           usage=Obj(prompt_tokens=8,completion_tokens=2,total_tokens=10))
            call = MagicMock(id="id",function=Obj(name="describe_table",arguments='{"table":"jobs"}'))
            call.model_dump.return_value = {"id":"id","type":"function","function":{"name":"describe_table","arguments":"{}"}}
            client.chat.completions.create.side_effect = [response(None,[call]),response("SELECT title FROM jobs",[])]
            with patch("llm.get_client",return_value=client), patch.dict("os.environ",LLM_PROVIDER="openrouter"):
                sql,stats = discovery.generate("schema:"+schema)
            self.assertTrue(discovery.fallback)
            self.assertEqual(stats["total_tokens"],20)
            self.assertEqual(sql,"SELECT title FROM jobs")
            self.assertEqual(discovery.calls,["describe_table"])
            discovery.rounds = 9
            with self.assertRaises(ValueError):
                discovery.complete(client,"x",[])

    def test_prune_and_order_are_independent(self):
        tables = {f"table_{i}":{"columns":{"id":"INT"},"keys":[]} for i in range(30)}
        tables["jobs"]={"columns":{"title":"TEXT"},"keys":[]}
        catalog = read_catalog.Catalog(tables)
        def generate(**opts):
            with patch("llm.call_llm",return_value=("SELECT title FROM jobs",{})) as model:
                _,meta = main.translate("list jobs",catalog.render(tables,False), db_conn=self.conn,
                    settings=effective(EngineSettings(**opts)),catalog=catalog,use_exemplars=False)
            return model.call_args.args[0],meta
        original,_ = generate(reorder=False)
        reordered,stats = generate()
        self.assertLess(original.index("[table_0]"),original.index("[jobs]"))
        self.assertLess(reordered.index("[jobs]"),reordered.index("[table_0]"))
        self.assertEqual(stats["tables_sent"],31)
        for table in tables:
            self.assertIn("["+table+"]",reordered)
        pruned,stats = generate(pruning=True)
        self.assertLess(stats["tables_sent"],31)
        self.assertIn("[jobs]",pruned)
        self.assertFalse(effective(EngineSettings(ranking=False,pruning=True))["pruning"])

    def test_relative_date_can_be_disabled_independently(self):
        _,_,prompts = self.run_draft(["SELECT title FROM jobs"],dynamicDate=False)
        self.assertIn("job positions",prompts[0])
        self.assertNotIn("Current date",prompts[0])
        _,_,prompts = self.run_draft(["SELECT title FROM jobs"],businessContext=False)
        self.assertNotIn("job positions",prompts[0])
        self.assertIn("Current date",prompts[0])

    def test_configuration_on_real_translation_route(self):
        import api
        from pydantic import ValidationError
        args = dict(user_query="list jobs this month", allowed_tables=["jobs"],
                    denied_columns=["jobs.secret"], engine_settings={})
        with self.assertRaises(ValidationError):
            api.TranslateRequest(**dict(args,engine_settings={"validation":"yes"}))
        with patch.object(api.database, "get_db_connection",return_value=self.conn), \
             patch.object(api.database, "get_mysql_connection",return_value=self.conn), \
             patch.object(main.llm,"call_llm",return_value=("SELECT title FROM jobs",{})) as model:
            result=api.translate_query(api.TranslateRequest(**args))
        self.assertEqual(result.metadata["validation_status"],"Passed")
        self.assertEqual(result.metadata["tables_available"],1)
        self.assertEqual(result.metadata["settings"]["pruning"],False)
        self.assertEqual(result.metadata["settings"],DEFAULTS)
        self.assertIsNotNone(model.call_args.kwargs["discovery"])
        prompt=model.call_args.args[0]
        self.assertIn("[jobs]", prompt)
        self.assertNotIn("[staff]",prompt)
        self.assertNotIn("secret",prompt)

    def test_no_compiler_does_not_pass_or_retry(self):
        with patch("llm.call_llm",return_value=("SELECT missing FROM jobs",{})) as model:
            _,stats=main.translate("list jobs","CREATE TABLE jobs(id int)",
                                   settings=effective(EngineSettings()))
        self.assertEqual(stats["validation_status"],"Unavailable")
        self.assertIsNone(stats["is_valid"])
        self.assertEqual(model.call_count,1)

    def test_separate_catalogs_for_different_permissions_and_databases(self):
        a,_ = self.catalog()
        b,_ = read_catalog.load(self.conn,"sqlite",["other"],[],True)
        self.assertNotIn("jobs",b.tables)
        self.assertNotIn("other",a.tables)
        second = sqlite3.connect(":memory:")
        self.addCleanup(second.close)
        second.execute("CREATE TABLE jobs(unique_col TEXT)")
        c,_ = read_catalog.load(second,"sqlite",["staff","jobs"],["jobs.secret"],True)
        self.assertEqual(list(c.tables["jobs"]["columns"]),["unique_col"])
        self.assertNotIn("unique_col",a.tables["jobs"]["columns"])
