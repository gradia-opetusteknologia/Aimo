You can build and run the UI app using podman with the following steps. The Dockerfile copies
both `shared/` and `UIApp/`, so the build context must be the repository root. Open a terminal in
the repository root.

1. Build the container image: This command builds an image from `UIApp/Dockerfile` and tags it as ostu-uiapp.
`podman build -f UIApp/Dockerfile -t ostu-uiapp .`

2. Run the container: This command starts a container from the ostu-uiapp image. It maps port 8081 on your machine to port 8080 in the container and runs it in the background. Create `UIApp/.env.docker` first (see `UIApp/.env.example`).
`podman run -d -p 8081:8080 --env-file UIApp/.env.docker --name ostu-uiapp-container ostu-uiapp`

After running these commands, your application should be accessible in your web browser at http://localhost:8081.

To run the whole stack (PostgreSQL, ProcessingApp and UIApp) at once, use `podman compose up --build`
in the repository root instead.

Here are some other useful commands:

To see running containers: `podman ps`
To view the container's logs: `podman logs ostu-uiapp-container`
To stop the container: `podman stop ostu-uiapp-container`
