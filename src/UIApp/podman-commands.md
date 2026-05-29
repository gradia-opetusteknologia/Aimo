You can build and run your application using podman with the following steps. Open a terminal in the UIApp directory.

1. Build the container image: This command builds an image from your Dockerfile and tags it as uiapp.
`podman build -t ostu-uiapp .`

2. Run the container: This command starts a container from the uiapp image. It maps port 8081 on your machine to port 8080 in the container and runs it in the background.
`podman run -d -p 8081:8080 --env-file .env.docker --name ostu-uiapp-container ostu-uiapp`

After running these commands, your application should be accessible in your web browser at http://localhost:8081.


Here are some other useful commands:

To see running containers: `podman ps`
To view the container's logs: `podman logs ostu-uiapp-container`
To stop the container: `podman stop ostu-uiapp-container`
