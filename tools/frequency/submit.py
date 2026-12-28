#!/usr/bin/env python3
"""Submit one private Frequency episode with an agent key. Python 3.9+."""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

endpoint = "https://workbench-331771642948.us-central1.run.app/v1/workbench/episodes"

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("topic", help="person, URL, or question")
    p.add_argument("--minutes", type=int, default=10, choices=range(5,21))
    p.add_argument("--direction", default="", help="angle, audience and storytelling preferences")
    p.add_argument("--video", action="store_true", help="also render a chapter MP4")
    p.add_argument("--cloud-job",action="store_true",help="Use the configured Codex Cloud identity (requires google-auth and requests)")
    brief = vars(p.parse_args())
    if brief.pop("cloud_job"):
        import google.auth
        from google.auth.transport.requests import AuthorizedSession
        creds,_=google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        session=AuthorizedSession(creds)
        session.max_redirects=0
        url="https://run.googleapis.com/v2/projects/parabolio-prod/locations/us-central1/jobs/frequency-submit:run"
        body={"overrides":{"containerOverrides":[{"env":[{"name":"BRIEF","value":json.dumps(brief)}]}]}}
        response=session.post(url,json=body,timeout=45)
        response.raise_for_status()
        execution=response.json()["metadata"]["name"]
        print("Started",execution,flush=True)
        import time
        for _ in range(45):
            time.sleep(6)
            state=session.get("https://run.googleapis.com/v2/"+execution,timeout=30)
            state.raise_for_status()
            data=state.json()
            if data.get("succeededCount") or data.get("failedCount"):
                if data.get("failedCount"):
                    sys.exit("Submission failed. Check Frequency Library before resubmitting.")
                print("Accepted. Production continues in Frequency.",flush=True)
                for attempt in range(3):
                    query='resource.type="cloud_run_job" AND labels."run.googleapis.com/execution_name"="'+execution.split("/")[-1]+'" AND textPayload:"Frequency accepted"'
                    result=session.post("https://logging.googleapis.com/v2/entries:list",json={"resourceNames":["projects/parabolio-prod"],"filter":query,"pageSize":1,"orderBy":"timestamp desc"},timeout=40)
                    if result.ok and result.json().get("entries"):
                        print(result.json()["entries"][0]["textPayload"].split()[-1])
                        return
                    time.sleep(3)
                print("https://zachbednarke.com/jazz/listen/")
                return
        sys.exit("Submission pending. Check Frequency Library before resubmitting.")
    token = os.environ.get("EPISODE_SUBMIT_TOKEN", "").strip()
    if not token:
        p.error("Create an agent key in Frequency → Agents and set EPISODE_SUBMIT_TOKEN in the agent's secret store.")
    request = urllib.request.Request(endpoint, data=json.dumps(brief).encode(),
        headers={"Content-Type":"application/json","Authorization":"Bearer "+token})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=60) as response:
            data = json.load(response)
            print(data["url"])
    except urllib.error.HTTPError as e:
        print("Request rejected", e.code, e.read(300).decode(errors="replace"), file=sys.stderr)
        sys.exit(1)
    except (ValueError, KeyError, OSError):
        sys.exit("Could not confirm submission. Check the library before retrying.")
if __name__ == "__main__":
    main()
