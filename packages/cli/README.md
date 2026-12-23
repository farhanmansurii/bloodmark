# @bloodmark/cli

`npx bloodmark` runs the native program `bloodmark` with the same arguments, and gives back its output and its exit code. The program itself is not in this package.

```sh
npx bloodmark check report.template.json --data report.data.json
npx bloodmark render report.template.json --data report.data.json -o report.pdf
```

It takes the program that `BLOODMARK_BIN` names, or else the first one with the name `bloodmark` on `PATH`. When there is none, it says so and ends with the exit code 127.

`npx bloodmark --help` lists the commands.
