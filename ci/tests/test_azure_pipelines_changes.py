import io
import json
import os
import unittest
from contextlib import redirect_stdout
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit


script = Path(__file__).resolve().parents[1] / "azure-pipelines-changes.py"
spec = spec_from_file_location("azure_pipelines_changes", script)
changes = module_from_spec(spec)
spec.loader.exec_module(changes)

BASE = "a" * 40
TARGET = "b" * 40
ENV = {
    "BUILD_REASON": "BatchedCI",
    "BUILD_SOURCEBRANCH": "refs/heads/develop",
    "BUILD_SOURCEVERSION": TARGET,
    "BUILD_REPOSITORY_ID": "repo",
    "SYSTEM_DEFINITIONID": "12",
}
BUILDS = {"value": [
    {"result": "failed", "reason": "batchedCI", "sourceVersion": "failed"},
    {"result": "succeeded", "reason": "manual", "sourceVersion": "manual"},
    {"result": "partiallySucceeded", "reason": "individualCI", "sourceVersion": BASE},
]}
DIFF = {
    "allChangesIncluded": True,
    "commonCommit": BASE,
    "changes": [
        {"changeType": "edit", "item": {"path": "/frontend", "isFolder": True}},
        {"changeType": "edit", "item": {"path": "/frontend/src/App.jsx"}},
        {"changeType": "delete", "item": {"path": "/backend/app.py"}},
    ],
}


class ChangeDetectionTests(unittest.TestCase):
    def test_maps_changed_files_to_jobs(self):
        cases = {
            "frontend/src/App.jsx": {"frontend", "sonar", "images", "build_frontend", "deploy", "deploy_frontend"},
            "requirements.txt": {"backend", "sonar", "images", "build_backend", "deploy", "deploy_backend", "deploy_wsserver"},
            "backend/Dockerfile": {"backend", "compose", "sonar", "images", "build_backend", "deploy", "deploy_backend", "deploy_wsserver"},
            "nginx/default.conf": {"compose", "sonar", "images", "build_nginx", "deploy", "deploy_nginx"},
            "backend/schema.sql": {"backend", "sonar", "images", "build_postgres", "deploy", "deploy_postgres"},
            "current-schema.sql": {"backend", "sonar", "images", "build_postgres", "deploy", "deploy_postgres"},
            "k8s/dev/redis-service.yaml": {"sonar", "deploy", "deploy_redis"},
            "k8s/dev/wsserver-deployment.yaml": {"sonar", "images", "build_backend", "deploy", "deploy_wsserver"},
            "k8s/dev/candlesticks-configmap.yaml": {"sonar", "images", "build_backend", "deploy", "deploy_app_config", "deploy_backend", "deploy_wsserver"},
            "k8s/dev/secret-provider.yaml": {
                "sonar", "images", "build_backend", "build_postgres", "deploy", "deploy_secret_provider",
                "deploy_backend", "deploy_wsserver", "deploy_postgres", "deploy_redis",
            },
            "k8s/dev/nginx-configmap.yaml": {"sonar", "images", "build_nginx", "deploy", "deploy_nginx"},
            "docker-compose.yml": {"compose", "sonar"},
            "infra/azure/dev/acr.tf": {"sonar"},
            "docs/setup.md": set(),
            "azure-pipelines.yml": changes.JOBS,
        }
        for path, expected in cases.items():
            with self.subTest(path=path):
                self.assertEqual(changes.affected_jobs([path]), expected)

    @patch.dict(os.environ, ENV, clear=True)
    def test_compares_against_last_successful_automatic_build(self):
        with patch.object(changes, "get_json", side_effect=[BUILDS, DIFF]) as api:
            with redirect_stdout(io.StringIO()) as output:
                changes.main()

        route, = api.call_args_list[1].args
        self.assertEqual(route, "git/repositories/repo/diffs/commits")
        self.assertEqual(api.call_args_list[1].kwargs["baseVersion"], BASE)
        self.assertEqual(api.call_args_list[1].kwargs["targetVersion"], TARGET)
        self.assertIn("variable=backend;isOutput=true]true", output.getvalue())
        self.assertIn("variable=frontend;isOutput=true]true", output.getvalue())
        self.assertIn("variable=compose;isOutput=true]false", output.getvalue())

    @patch.dict(os.environ, ENV, clear=True)
    def test_ambiguous_comparisons_run_every_job(self):
        responses = (
            [{"value": []}],
            [BUILDS, {**DIFF, "allChangesIncluded": False}],
            [BUILDS, {**DIFF, "commonCommit": "unrelated"}],
            [BUILDS, {**DIFF, "changes": [{"changeType": "rename"}]}],
        )
        for response in responses:
            with self.subTest(response=response):
                with patch.object(changes, "get_json", side_effect=response):
                    self.assert_runs_every_job()

    @patch.dict(os.environ, ENV, clear=True)
    def test_build_api_denial_runs_every_job(self):
        denied = HTTPError("https://example.invalid", 403, "Denied", None, None)
        with patch.object(changes, "get_json", side_effect=denied):
            self.assertIn("HTTP 403", self.assert_runs_every_job())

    @patch.dict(os.environ, {"BUILD_REASON": "Manual"}, clear=True)
    def test_manual_invocation_does_not_query_azure(self):
        with patch.object(changes, "get_json") as api:
            self.assert_runs_every_job()
        api.assert_not_called()

    @patch.dict(os.environ, {
        "SYSTEM_COLLECTIONURI": "https://example.invalid/org/",
        "SYSTEM_TEAMPROJECTID": "project",
        "SYSTEM_ACCESSTOKEN": "test-token",
    }, clear=True)
    def test_builds_authenticated_api_request(self):
        payload = {"value": []}
        with patch.object(changes, "urlopen", return_value=io.BytesIO(json.dumps(payload).encode())) as request:
            self.assertEqual(changes.get_json("build/builds", branchName="refs/heads/develop"), payload)

        sent, = request.call_args.args
        url = urlsplit(sent.full_url)
        self.assertEqual(url.path, "/org/project/_apis/build/builds")
        self.assertEqual(parse_qs(url.query), {"api-version": ["7.1"], "branchName": ["refs/heads/develop"]})
        self.assertEqual(sent.get_header("Authorization"), "Bearer test-token")

    def assert_runs_every_job(self):
        with redirect_stdout(io.StringIO()) as output:
            changes.main()
        result = output.getvalue()
        for job in changes.JOBS:
            self.assertIn(f"variable={job};isOutput=true]true", result)
        return result
