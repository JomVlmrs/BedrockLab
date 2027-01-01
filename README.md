# BedrockLab

Beginner-friendly guide to Minecraft Bedrock add-ons, installation steps, and add-ons vs. mods.

## Pages

- `/` — Home (website introduction, Android/iPhone/Windows install guide, and Add-ons vs. Mods)
- `/downloads` — Coming soon
- `/guides` — Coming soon
- `/tools` — Coming soon
- `/wikis` — Coming soon

## Features

- Crisp, zero-blur 3D Minecraft Bedrock-style panorama background with Perlin-noise biomes, drifting clouds, and seamless cross-page persistence
- Clean extensionless URLs (`/downloads`, `/guides`, `/tools`, `/wikis`)
- Responsive desktop & phone navigation with compact translucent overlapping mobile menu
- Locally bundled Minecraft-style pixel font (`Monocraft`)
- Ready for custom domain deployment (`public/CNAME` → `bedrocklab.org`)

## Development

```bash
npm install
npm run dev
npm run build
```

## GitHub Pages Deployment

In your GitHub repository, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**. Every push to `main` automatically builds and publishes the site with the correct URL base path.

## License

Licensed under the [MIT License](LICENSE).

## Disclaimer

Not affiliated with Mojang or Microsoft. Built with AI from the owner's idea.
