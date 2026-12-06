#!/usr/bin/env bash
set -euo pipefail

: "${KUBECONFIG:?Kubernetes@1 login must provide KUBECONFIG}"

kube=(kubectl --namespace candlesticks-dev)
manifests=k8s/dev

deploy_image() {
    local workload=$1 manifest=$2 container=$3 image=$4
    kubectl set image --local -f "$manifests/$manifest" "$container=$image" -o yaml |
        "${kube[@]}" apply -f -
    "${kube[@]}" rollout status "$workload" --timeout=5m
}

if [[ "${DEPLOY_APP_CONFIG:-}" != false ]]; then
    "${kube[@]}" apply -f "$manifests/candlesticks-configmap.yaml"
fi

if [[ "${DEPLOY_SECRET_PROVIDER:-}" != false ]]; then
    "${kube[@]}" apply -f "$manifests/secret-provider.yaml"
fi

if [[ "${DEPLOY_POSTGRES:-}" != false ]]; then
    "${kube[@]}" apply -f "$manifests/postgres-service.yaml"
    deploy_image statefulset/postgres postgres-container.yaml postgres "$POSTGRES_IMAGE"
fi

if [[ "${DEPLOY_REDIS:-}" != false ]]; then
    "${kube[@]}" apply -f "$manifests/redis-service.yaml"
    # Redis reads its mounted credentials at startup.
    checksum=$(sha256sum "$manifests/secret-provider.yaml")
    patch=$(printf '{"spec":{"template":{"metadata":{"annotations":{"candlesticks.dev/secret-provider-checksum":"%s"}}}}}' "${checksum%% *}")
    kubectl patch --local -f "$manifests/redis-container.yaml" --type merge --patch "$patch" -o yaml |
        "${kube[@]}" apply -f -
    "${kube[@]}" rollout status statefulset/redis --timeout=5m
fi

if [[ "${DEPLOY_BACKEND:-}" != false ]]; then
    "${kube[@]}" apply -f "$manifests/backend-service.yaml"
    deploy_image deployment/candlesticks-backend backend-deployment.yaml backend "$BACKEND_IMAGE"
fi

if [[ "${DEPLOY_WSSERVER:-}" != false ]]; then
    "${kube[@]}" apply -f "$manifests/wsserver-service.yaml"
    deploy_image deployment/candlesticks-wsserver wsserver-deployment.yaml wsserver "$BACKEND_IMAGE"
fi

if [[ "${DEPLOY_FRONTEND:-}" != false ]]; then
    target_port=$("${kube[@]}" get service candlesticks-frontend \
        --ignore-not-found -o 'jsonpath={.spec.ports[?(@.port==5173)].targetPort}')
    if [[ "$target_port" == 5173 ]]; then
        # The named port targets 5173 on old pods and 80 on new pods.
        "${kube[@]}" patch service candlesticks-frontend --type=strategic \
            --patch '{"spec":{"ports":[{"port":5173,"targetPort":"http"}]}}'
    fi
    deploy_image deployment/candlesticks-frontend frontend-deployment.yaml frontend "$FRONTEND_IMAGE"
    "${kube[@]}" apply -f "$manifests/frontend-service.yaml"
fi

if [[ "${DEPLOY_NGINX:-}" != false ]]; then
    "${kube[@]}" apply -f "$manifests/nginx-configmap.yaml" -f "$manifests/nginx-service.yaml"
    deploy_image deployment/candlesticks-nginx nginx-deployment.yaml nginx "$NGINX_IMAGE"
fi
