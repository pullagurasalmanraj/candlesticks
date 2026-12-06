#! /bin/bash

url="http://localhost:8000/api/health"

echo "url:$url"

if result=$(curl -sS -o /dev/null -w "%{http_code} %{time_total}" --max-time 5 "$url");then

curl_exit=0
else
curl_exit=$?
fi

if [ "$curl_exit" -ne 0 ]; then 
echo "connection refused"
echo "curl code: $curl_exit"
exit 2
fi

read -r http_code response_time <<< "$result"

echo "result:$result"
echo "http status: $http_code"
echo "response:$response_time"

if [ "$http_code" -eq 200 ];then
echo "healthy"
exit 0
else
echo "unhealthy"
exit 1
fi

