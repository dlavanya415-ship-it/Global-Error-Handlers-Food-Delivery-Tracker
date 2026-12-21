package com.delivery.tracker.config;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.math.BigDecimal;

@Validated
@ConfigurationProperties(prefix = "tracker")
public class TrackerProperties {

    @Min(0)
    @Max(100_000)
    private int datasetSize = 35_000;

    @Min(1)
    @Max(200_000)
    private int maxDatasetCapacity = 50_000;

    private long randomSeed = 19_035_000L;

    private boolean seedOnStartup = true;

    @Min(1)
    @Max(500)
    private int defaultPageSize = 25;

    @Min(1)
    @Max(1_000)
    private int maxPageSize = 200;

    @Min(1)
    @Max(100_000)
    private int maxPageNumber = 5_000;

    @Min(1)
    @Max(500)
    private int maxQueryLength = 120;

    @Min(4)
    @Max(64)
    private int maxIdLength = 32;

    @NotNull
    @DecimalMin("1.00")
    private BigDecimal maxAmount = new BigDecimal("10000.00");

    @Min(1)
    @Max(1_440)
    private int maxEtaMinutes = 300;

    @NotBlank
    @Size(min = 3, max = 64)
    @Pattern(regexp = "^[A-Za-z][A-Za-z0-9-]*$", message = "Correlation header must contain only letters, digits, and hyphens")
    private String correlationHeader = "X-Correlation-ID";

    @Min(8)
    @Max(128)
    private int maxCorrelationIdLength = 64;

    private boolean exposeDiagnosticsEndpoints = true;

    @NotBlank
    @Pattern(regexp = "^https?://.+/$", message = "Error base URI must be an http(s) URI ending with '/'")
    private String errorBaseUri = "https://api.food-delivery-tracker.local/errors/";

    @Valid
    @NotNull
    private PerformanceBudgets performance = new PerformanceBudgets();

    @AssertTrue(message = "defaultPageSize must be less than or equal to maxPageSize")
    public boolean isPageSizeRangeValid() {
        return defaultPageSize <= maxPageSize;
    }

    @AssertTrue(message = "datasetSize must be less than or equal to maxDatasetCapacity")
    public boolean isDatasetCapacityValid() {
        return datasetSize <= maxDatasetCapacity;
    }

    public int getDatasetSize() { return datasetSize; }
    public void setDatasetSize(int datasetSize) { this.datasetSize = datasetSize; }
    public int getMaxDatasetCapacity() { return maxDatasetCapacity; }
    public void setMaxDatasetCapacity(int maxDatasetCapacity) { this.maxDatasetCapacity = maxDatasetCapacity; }
    public long getRandomSeed() { return randomSeed; }
    public void setRandomSeed(long randomSeed) { this.randomSeed = randomSeed; }
    public boolean isSeedOnStartup() { return seedOnStartup; }
    public void setSeedOnStartup(boolean seedOnStartup) { this.seedOnStartup = seedOnStartup; }
    public int getDefaultPageSize() { return defaultPageSize; }
    public void setDefaultPageSize(int defaultPageSize) { this.defaultPageSize = defaultPageSize; }
    public int getMaxPageSize() { return maxPageSize; }
    public void setMaxPageSize(int maxPageSize) { this.maxPageSize = maxPageSize; }
    public int getMaxPageNumber() { return maxPageNumber; }
    public void setMaxPageNumber(int maxPageNumber) { this.maxPageNumber = maxPageNumber; }
    public int getMaxQueryLength() { return maxQueryLength; }
    public void setMaxQueryLength(int maxQueryLength) { this.maxQueryLength = maxQueryLength; }
    public int getMaxIdLength() { return maxIdLength; }
    public void setMaxIdLength(int maxIdLength) { this.maxIdLength = maxIdLength; }
    public BigDecimal getMaxAmount() { return maxAmount; }
    public void setMaxAmount(BigDecimal maxAmount) { this.maxAmount = maxAmount; }
    public int getMaxEtaMinutes() { return maxEtaMinutes; }
    public void setMaxEtaMinutes(int maxEtaMinutes) { this.maxEtaMinutes = maxEtaMinutes; }
    public String getCorrelationHeader() { return correlationHeader; }
    public void setCorrelationHeader(String correlationHeader) { this.correlationHeader = correlationHeader; }
    public int getMaxCorrelationIdLength() { return maxCorrelationIdLength; }
    public void setMaxCorrelationIdLength(int maxCorrelationIdLength) { this.maxCorrelationIdLength = maxCorrelationIdLength; }
    public boolean isExposeDiagnosticsEndpoints() { return exposeDiagnosticsEndpoints; }
    public void setExposeDiagnosticsEndpoints(boolean exposeDiagnosticsEndpoints) { this.exposeDiagnosticsEndpoints = exposeDiagnosticsEndpoints; }
    public String getErrorBaseUri() { return errorBaseUri; }
    public void setErrorBaseUri(String errorBaseUri) { this.errorBaseUri = errorBaseUri; }
    public PerformanceBudgets getPerformance() { return performance; }
    public void setPerformance(PerformanceBudgets performance) { this.performance = performance; }

    public static class PerformanceBudgets {
        @Min(1) @Max(60_000) private long seedBudgetMs = 1_500;
        @Min(1) @Max(5_000) private long lookupBudgetMs = 5;
        @Min(1) @Max(10_000) private long queryBudgetMs = 80;
        @Min(1) @Max(10_000) private long summaryBudgetMs = 60;
        @Min(1) @Max(5_000) private long mutationBudgetMs = 20;

        public long getSeedBudgetMs() { return seedBudgetMs; }
        public void setSeedBudgetMs(long seedBudgetMs) { this.seedBudgetMs = seedBudgetMs; }
        public long getLookupBudgetMs() { return lookupBudgetMs; }
        public void setLookupBudgetMs(long lookupBudgetMs) { this.lookupBudgetMs = lookupBudgetMs; }
        public long getQueryBudgetMs() { return queryBudgetMs; }
        public void setQueryBudgetMs(long queryBudgetMs) { this.queryBudgetMs = queryBudgetMs; }
        public long getSummaryBudgetMs() { return summaryBudgetMs; }
        public void setSummaryBudgetMs(long summaryBudgetMs) { this.summaryBudgetMs = summaryBudgetMs; }
        public long getMutationBudgetMs() { return mutationBudgetMs; }
        public void setMutationBudgetMs(long mutationBudgetMs) { this.mutationBudgetMs = mutationBudgetMs; }
    }
}
