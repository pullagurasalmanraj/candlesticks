"""Select Azure Pipelines jobs using files changed since a successful CI run."""

import json
import os
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


WORKLOAD_IMAGES = {
    "frontend": "build_frontend",
    "backend": "build_backend",
    "wsserver": "build_backend",
    "nginx": "build_nginx",
    "postgres": "build_postgres",
}
WORKLOADS = {*WORKLOAD_IMAGES, "redis"}
DEPLOY_TARGETS = {*WORKLOADS, "app_config", "secret_provider"}
JOBS = frozenset({
    "frontend", "backend", "compose", "sonar", "images", "deploy",
    *WORKLOAD_IMAGES.values(), *(f"deploy_{target}" for target in DEPLOY_TARGETS),
})
CI_REASONS = {"individualci", "batchedci"}
DOCKERFILES = {
    "backend/Dockerfile", "backend/postgres.Dockerfile",
    "frontend/Dockerfile", "nginx/Dockerfile",
}
POSTGRES_INPUTS = {"backend/postgres.Dockerfile", "backend/schema.sql", "current-schema.sql"}
DEV_MANIFESTS = {
    "candlesticks-configmap.yaml": {"app_config", "backend", "wsserver"},
    "secret-provider.yaml": {"secret_provider", "backend", "wsserver", "postgres", "redis"},
    "nginx-configmap.yaml": {"nginx"},
    "postgres-container.yaml": {"postgres"},
    "redis-container.yaml": {"redis"},
    **{
        f"{name}-{kind}.yaml": {name}
        for name in WORKLOADS
        for kind in (["service", "deployment"] if name not in {"postgres", "redis"} else ["service"])
    },
}


def get_json(route, **query):
    collection = os.environ["SYSTEM_COLLECTIONURI"].rstrip("/")
    project = os.environ["SYSTEM_TEAMPROJECTID"]
    query["api-version"] = "7.1"
    request = Request(f"{collection}/{project}/_apis/{route}?{urlencode(query)}")
    request.add_unredirected_header("Authorization", f"Bearer {os.environ['SYSTEM_ACCESSTOKEN']}")
    with urlopen(request, timeout=10) as response:
        return json.load(response)


def changed_files():
    if os.environ["BUILD_REASON"].lower() not in CI_REASONS:
        raise ValueError("This is not an automatic branch build.")

    builds = get_json(
        "build/builds", definitions=os.environ["SYSTEM_DEFINITIONID"],
        branchName=os.environ["BUILD_SOURCEBRANCH"], statusFilter="completed",
        queryOrder="finishTimeDescending", **{"$top": 30},
    )["value"]
    base = next((build["sourceVersion"] for build in builds
                 if build["result"] in {"succeeded", "partiallySucceeded"}
                 and build["reason"].lower() in CI_REASONS), None)
    target = os.environ["BUILD_SOURCEVERSION"]
    if not base or base == target:
        raise ValueError("No prior CI revision to compare.")

    repo = os.environ["BUILD_REPOSITORY_ID"]
    diff = get_json(
        f"git/repositories/{repo}/diffs/commits", baseVersion=base,
        baseVersionType="commit", targetVersion=target, targetVersionType="commit",
        diffCommonCommit="false", **{"$top": 250},
    )
    if diff.get("allChangesIncluded") is not True or diff.get("commonCommit") != base:
        raise ValueError("The comparison is incomplete or the branch history changed.")

    paths = []
    for change in diff["changes"]:
        if "rename" in change["changeType"].lower():
            raise ValueError("The comparison includes a rename.")
        item = change["item"]
        if not item.get("isFolder") and item.get("gitObjectType") != "tree":
            paths.append(item["path"].lstrip("/"))

    print(f"Found {len(paths)} changed files since successful CI commit {base[:12]}.")
    return paths


def affected_jobs(paths):
    jobs = set()
    deploy_targets = set()
    for path in paths:
        if path in {"README.md", "CLAUDE.md"} or path.startswith("docs/"):
            continue

        jobs.add("sonar")
        if path in DOCKERFILES:
            jobs.add("compose")

        if path.startswith("frontend/"):
            jobs.add("frontend")
            deploy_targets.add("frontend")
        elif path in POSTGRES_INPUTS:
            jobs.add("backend")
            deploy_targets.add("postgres")
        elif path == "requirements.txt" or path.startswith("backend/"):
            jobs.add("backend")
            deploy_targets.update(("backend", "wsserver"))
        elif path.startswith("nginx/"):
            jobs.add("compose")
            deploy_targets.add("nginx")
        elif path.startswith("k8s/dev/"):
            deploy_targets.update(DEV_MANIFESTS.get(path.removeprefix("k8s/dev/"), ()))
        elif path in {"docker-compose.yml", "deploy.sh"} or path.startswith("monitoring/"):
            jobs.add("compose")
        elif not path.startswith(("infra/", "sonarqube/")):
            return JOBS
    image_jobs = {WORKLOAD_IMAGES[target] for target in deploy_targets & WORKLOAD_IMAGES.keys()}
    if image_jobs:
        jobs.update({"images", *image_jobs})
    if deploy_targets:
        jobs.add("deploy")
        jobs.update(f"deploy_{target}" for target in deploy_targets)
    return jobs


def main():
    try:
        jobs = affected_jobs(changed_files())
    except HTTPError as error:
        print(f"Azure DevOps returned HTTP {error.code} during change detection. Using the full pipeline.")
        jobs = JOBS
    except (OSError, KeyError, TypeError, ValueError):
        print("Change detection could not narrow this run. Using the full pipeline.")
        jobs = JOBS

    for job in sorted(JOBS):
        enabled = "true" if job in jobs else "false"
        print(f"##vso[task.setvariable variable={job};isOutput=true]{enabled}")


if __name__ == "__main__":
    main()
