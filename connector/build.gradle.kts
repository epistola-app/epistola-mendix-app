plugins {
    `java-library`
    id("com.diffplug.spotless") version "8.12.0"
    id("org.cyclonedx.bom") version "3.6.1"
}

group = "epistola.connector"
version = "0.1.0"

repositories {
    mavenCentral()
    // Until client-java is released: ../scripts/client.sh builds it.
    maven(rootDir.resolve("../build/maven")) { content { includeGroup("app.epistola.contract") } }
}

dependencies {
    implementation("app.epistola.contract:client-java:2.2-SNAPSHOT")
    implementation("com.fasterxml.jackson.core:jackson-databind:2.23.1")
    implementation("org.jsoup:jsoup:1.24.1")
    testImplementation(platform("org.junit:junit-bom:6.1.3"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

// Mendix 10 and 11 run on Java 21; newer versions may use a newer one.
tasks.withType<JavaCompile> {
    options.release = 21
    options.compilerArgs.addAll(listOf("-Xlint:all", "-Werror"))
}

tasks.test {
    useJUnitPlatform()
    systemProperty("version", version)
    // The module names the same libraries for Mendix; ModuleTest compares.
    systemProperty("libraries", configurations.implementation.get().dependencies.joinToString(" ") { "${it.group}:${it.name}:${it.version}" })
    inputs.file("../module/module.scm")
    testLogging { events("passed", "skipped", "failed") }
    // Only for the test against a running Epistola; see README.md.
    listOf("EPISTOLA_URL", "EPISTOLA_TENANT", "EPISTOLA_API_KEY", "EPISTOLA_NAMESPACE", "EPISTOLA_CATALOG").forEach { inputs.property(it, System.getenv(it) ?: "") }
}

// What the module ships, for the scan on vulnerabilities (mise run vulnerabilities).
tasks.cyclonedxDirectBom { includeConfigs = listOf("runtimeClasspath") }

spotless { java { palantirJavaFormat() } }
